import { PDFParse } from 'pdf-parse';
import User from '../models/User.js';
import PlacementEvent from '../models/PlacementEvent.js';
import * as audienceSync from './audienceSyncService.js';

/**
 * Admin-facing service. The Admin Portal owns the upload UI and the
 * confirm/reject workflow; this module owns the part the brief asks the User
 * Portal to guarantee will work correctly: turning a PDF into a verified,
 * matched list of student ObjectIds, and safely writing that list onto a
 * PlacementEvent through the same eligibility pipeline everything else uses.
 *
 * Matching precedence, per the brief: college email first, then roll number,
 * then name plus one more identifier. Name alone is never sufficient — two
 * students can share a name, and a silent mismatch here means the wrong
 * student gets (or misses) an interview.
 */

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
// Roll numbers in this codebase look like "CS21001" — adjust to your college's
// actual format; the seed data uses this pattern.
const ROLL_RE = /\b[A-Z]{2,4}\d{4,8}\b/g;

/** Extracts raw text from an uploaded PDF buffer. */
export async function extractText(buffer) {
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return result.text || '';
  } finally {
    await parser.destroy();
  }
}

/**
 * Splits extracted text into row-like records. PDF text extraction rarely
 * preserves table structure, so this looks for one identifier per line
 * (email or roll number) rather than assuming a fixed column layout —
 * that's the deliberately conservative choice: better to ask the admin to
 * re-export a cleaner PDF than to silently misassign a row.
 */
export function parseStudentRows(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows = [];

  for (const line of lines) {
    const email = line.match(EMAIL_RE)?.[0]?.toLowerCase() || null;
    const roll = line.match(ROLL_RE)?.[0]?.toUpperCase() || null;
    if (!email && !roll) continue; // a heading or a blank decorative line — not a student row

    const nameGuess = line
      .replace(EMAIL_RE, '')
      .replace(ROLL_RE, '')
      .replace(/[,|\t]+/g, ' ')
      .trim()
      .slice(0, 80);

    rows.push({ raw: line, email, roll, nameGuess: nameGuess || null });
  }
  return rows;
}

/**
 * Matches parsed rows against the User collection. Returns matched rows with
 * a resolved studentId, and unmatched rows for the admin to review — nothing
 * here writes to the database, so a bad PDF can never silently corrupt an
 * event's eligible list. That only happens in confirmEligibility below.
 */
export async function matchStudents(rows) {
  const emails = rows.filter((r) => r.email).map((r) => r.email);
  const rolls = rows.filter((r) => r.roll).map((r) => r.roll);

  const [byEmail, byRoll] = await Promise.all([
    User.find({ email: { $in: emails } }).select('_id email rollNumber name').lean(),
    User.find({ rollNumber: { $in: rolls } }).select('_id email rollNumber name').lean()
  ]);
  const emailIndex = new Map(byEmail.map((u) => [u.email.toLowerCase(), u]));
  const rollIndex = new Map(byRoll.map((u) => [u.rollNumber?.toUpperCase(), u]));

  const matched = [];
  const unmatched = [];

  for (const row of rows) {
    // Precedence: email first (most reliable, unique), then roll number.
    // Name is carried along for the admin's review screen but never used
    // alone to resolve an identity.
    const user = (row.email && emailIndex.get(row.email)) || (row.roll && rollIndex.get(row.roll)) || null;

    if (user) {
      matched.push({
        studentId: user._id,
        matchedOn: row.email && emailIndex.get(row.email) ? 'email' : 'rollNumber',
        row,
        user: { id: user._id, name: user.name, email: user.email, rollNumber: user.rollNumber }
      });
    } else {
      unmatched.push({ row, reason: row.email ? 'No student with this email' : 'No student with this roll number' });
    }
  }

  return { matched, unmatched, total: rows.length };
}

/** End-to-end preview: PDF buffer in, matched/unmatched student list out. Nothing is persisted. */
export async function previewFromPdf(buffer) {
  const text = await extractText(buffer);
  const rows = parseStudentRows(text);
  return matchStudents(rows);
}

/**
 * The confirm step. Only ever called after an admin has reviewed the preview
 * and explicitly approved it — this is the one function in this file that
 * actually writes eligibleStudents, and it always routes the change through
 * the audience sync orchestrator so reminders, push and Google Calendar
 * reconcile in the same call rather than drifting out of sync with the roster.
 */
export async function confirmEligibility(eventId, studentIds) {
  const event = await PlacementEvent.findByIdAndUpdate(
    eventId,
    { $set: { eligibleStudents: studentIds, 'audience.mode': 'ROSTER' } },
    { new: true }
  );
  if (!event) throw Object.assign(new Error('Event not found'), { status: 404 });

  const result = await audienceSync.onEligibilityChanged(event);
  return { event, ...result };
}
