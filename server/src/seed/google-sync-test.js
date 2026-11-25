import 'dotenv/config';
import mongoose from 'mongoose';
import { google } from 'googleapis';
import { connectDB } from '../config/db.js';
import User from '../models/User.js';
import Company from '../models/Company.js';
import Application from '../models/Application.js';
import PlacementEvent from '../models/PlacementEvent.js';
import CalendarSync from '../models/CalendarSync.js';
import {
  syncEligibleAudience, reconcileEventSync, cancelEventSync
} from '../services/googleCalendarSyncService.js';

/**
 * Tests OnCampus's own sync logic with a recording FAKE of Google's client.
 * This proves insert-once / patch-on-change / delete-on-ineligible / no
 * duplicates / skip-unconnected. It does NOT prove Google's OAuth consent
 * flow or that a real calendar receives events — that needs real credentials
 * and is covered by the manual procedure in the README.
 *
 *   npm run test:google
 */
process.env.GOOGLE_CLIENT_ID ||= 'fake-client-id';
process.env.GOOGLE_CLIENT_SECRET ||= 'fake-secret';
process.env.GOOGLE_REDIRECT_URI ||= 'http://localhost:5001/api/google/callback';

const calls = [];
let n = 0;
google.calendar = () => ({
  events: {
    insert: async ({ requestBody }) => { const id = `g${++n}`; calls.push({ op: 'insert', id, body: requestBody }); return { data: { id, htmlLink: `https://cal/${id}` } }; },
    patch: async ({ eventId, requestBody }) => { calls.push({ op: 'patch', id: eventId, body: requestBody }); return { data: { id: eventId, htmlLink: `https://cal/${eventId}` } }; },
    delete: async ({ eventId }) => { calls.push({ op: 'delete', id: eventId }); return {}; }
  }
});
const count = (op) => calls.filter((c) => c.op === op).length;

let failures = 0;
const check = (label, actual, expected) => {
  const pass = JSON.stringify(actual) === JSON.stringify(expected);
  if (!pass) failures++;
  console.log(`  ${pass ? 'pass' : 'FAIL'}  ${label}${pass ? '' : ` — got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`}`);
};

async function run() {
  await connectDB(process.env.MONGO_URI);
  // Clear leftovers from any earlier aborted run so the test is repeatable.
  const stale = await Company.findOne({ name: 'SyncTestCo' });
  if (stale) {
    const evs = await PlacementEvent.find({ companyId: stale._id }).select('_id').lean();
    await CalendarSync.deleteMany({ eventId: { $in: evs.map((e) => e._id) } });
    await PlacementEvent.deleteMany({ companyId: stale._id });
    await Application.deleteMany({ companyId: stale._id });
    await Company.deleteOne({ _id: stale._id });
  }
  await User.deleteMany({ email: /^sync-[abc]@t\.edu$/ });

  const hash = await User.hashPassword('x');
  const company = await Company.create({ name: 'SyncTestCo', slug: 'synctestco' });
  const connected = { google: { refreshToken: 'fake-refresh', email: 'x@gmail.com', connectedAt: new Date() } };
  const [A, B, C] = await User.insertMany([
    { name: 'A', email: 'sync-a@t.edu', passwordHash: hash, ...connected },
    { name: 'B', email: 'sync-b@t.edu', passwordHash: hash, ...connected },
    { name: 'C', email: 'sync-c@t.edu', passwordHash: hash } // eligible but NOT connected
  ]);
  await Application.insertMany([
    { studentId: A._id, companyId: company._id, status: 'ASSESSMENT_SELECTED' },
    { studentId: B._id, companyId: company._id, status: 'APPLIED' },
    { studentId: C._id, companyId: company._id, status: 'ASSESSMENT_SELECTED' }
  ]);
  const start = new Date(Date.now() + 5 * 86400000);
  const event = await PlacementEvent.create({
    companyId: company._id, title: 'Online assessment', eventType: 'ONLINE_ASSESSMENT',
    startDateTime: start, endDateTime: new Date(start.getTime() + 3600000),
    location: 'Remote', audience: { mode: 'STATUS', requiredStatuses: ['ASSESSMENT_SELECTED'] }
  });
  const syncedFor = async () => (await CalendarSync.find({ eventId: event._id }).lean()).map((s) => String(s.studentId)).sort();
  const ids = (...u) => u.map((x) => String(x._id)).sort();

  console.log('\nInitial sync — only eligible AND connected students');
  await syncEligibleAudience(event);
  check('one Google event created', count('insert'), 1);
  check('only A is mirrored (B ineligible, C not connected)', await syncedFor(), ids(A));
  const body = calls[0].body;
  check('title identifies OnCampus + company + event', /OnCampus.*SyncTestCo.*Online assessment/.test(body.summary), true);
  check('Asia/Kolkata timezone', body.start.timeZone, 'Asia/Kolkata');
  check('reminders: custom, not defaults', body.reminders.useDefault, false);
  check('reminders: 1 day + 2 hours', body.reminders.overrides.map((o) => `${o.method}:${o.minutes}`), ['popup:1440', 'popup:120']);
  check('start time sent correctly', body.start.dateTime, start.toISOString());

  console.log('\nRe-sync and update — patch, never duplicate');
  await syncEligibleAudience(event);
  check('second sync patches, no new insert', [count('insert'), count('patch')], [1, 1]);
  const moved = new Date(start.getTime() + 25 * 3600000);
  event.startDateTime = moved; event.endDateTime = new Date(moved.getTime() + 3600000);
  await event.save();
  await syncEligibleAudience(event);
  check('time change patches the same Google event', [count('insert'), count('patch')], [1, 2]);
  check('patched with the new time', calls.at(-1).body.start.dateTime, moved.toISOString());
  check('patched the original googleEventId', calls.at(-1).id, 'g1');

  console.log('\nEligibility gained — reconcile adds the newcomer');
  await Application.updateOne({ studentId: B._id, companyId: company._id }, { status: 'ASSESSMENT_SELECTED' });
  await reconcileEventSync(event);
  check('B now mirrored too (2 inserts total)', count('insert'), 2);
  check('both A and B in CalendarSync', await syncedFor(), ids(A, B));

  console.log('\nEligibility lost — reconcile removes the Google event');
  await Application.updateOne({ studentId: A._id, companyId: company._id }, { status: 'REJECTED' });
  await reconcileEventSync(event);
  check('A\'s Google event deleted', calls.filter((c) => c.op === 'delete').map((c) => c.id), ['g1']);
  check('only B remains mirrored', await syncedFor(), ids(B));

  console.log('\nReconnect / re-eligible — no duplicates');
  await Application.updateOne({ studentId: A._id, companyId: company._id }, { status: 'ASSESSMENT_SELECTED' });
  await syncEligibleAudience(event);
  const insertsAfterReturn = count('insert');
  await syncEligibleAudience(event);
  await syncEligibleAudience(event);
  check('repeated syncs add no further inserts', count('insert'), insertsAfterReturn);
  check('exactly one CalendarSync row per student', (await syncedFor()).length, 2);

  console.log('\nDB-level duplicate protection');
  let blocked = false;
  try { await CalendarSync.create({ studentId: B._id, eventId: event._id, googleEventId: 'dup' }); } catch { blocked = true; }
  check('unique studentId+eventId index rejects a duplicate', blocked, true);

  console.log('\nCancellation — everything is removed');
  await cancelEventSync(event);
  check('no CalendarSync rows remain', (await syncedFor()).length, 0);
  check('a Google delete was issued for each mirrored student', count('delete') >= 3, true);

  console.log('\nNon-connected students are never touched');
  check('C never appears in CalendarSync', (await CalendarSync.countDocuments({ studentId: C._id })), 0);

  // cleanup
  await CalendarSync.deleteMany({ eventId: event._id });
  await PlacementEvent.deleteOne({ _id: event._id });
  await Application.deleteMany({ companyId: company._id });
  await User.deleteMany({ email: /^sync-[abc]@t\.edu$/ });
  await Company.deleteOne({ _id: company._id });

  console.log(failures === 0 ? '\nAll checks passed.\n' : `\n${failures} check(s) failed.\n`);
  await mongoose.connection.close();
  process.exit(failures === 0 ? 0 : 1);
}
run().catch(async (e) => { console.error(e); await mongoose.connection.close(); process.exit(1); });
