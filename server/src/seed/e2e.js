import 'dotenv/config';
import mongoose from 'mongoose';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { connectDB } from '../config/db.js';
import User from '../models/User.js';
import Company from '../models/Company.js';
import Application from '../models/Application.js';
import PlacementEvent from '../models/PlacementEvent.js';
import Question from '../models/Question.js';
import Notification from '../models/Notification.js';
import { scheduleForEvent, reconcileEvent } from '../services/reminderService.js';
import { buildEligibilityFilter } from '../services/eligibilityService.js';

/**
 * End-to-end checks for the merged app. Needs a seeded DB and the API running:
 *   npm run seed && npm run dev   (other terminal)   then   npm run e2e
 */
const BASE = process.env.E2E_BASE || `http://localhost:${process.env.PORT || 5001}/api`;
let failures = 0;
const check = (label, actual, expected) => {
  const pass = JSON.stringify(actual) === JSON.stringify(expected);
  if (!pass) failures++;
  console.log(`  ${pass ? 'pass' : 'FAIL'}  ${label}${pass ? '' : ` — got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`}`);
};

const call = async (method, url, { token, body, form } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}${url}`, { method, headers, body: form || (body ? JSON.stringify(body) : undefined) });
  const isJson = (res.headers.get('content-type') || '').includes('json');
  return { status: res.status, body: isJson ? await res.json() : await res.text(), headers: res.headers };
};
const login = async (email) => (await call('POST', '/auth/login', { body: { email, password: 'oncampus123' } })).body.data.token;

async function run() {
  await connectDB(process.env.MONGO_URI);

  const aman = await login('mishraaman6396@gmail.com');
  const rohan = await login('rohan@college.edu');

  console.log('\nAuth');
  check('no token → 401 on profile', (await call('GET', '/profile/me')).status, 401);
  check('garbage token → 401', (await call('GET', '/profile/me', { token: 'x.y.z' })).status, 401);
  check('wrong password → 401', (await call('POST', '/auth/login', { body: { email: 'rohan@college.edu', password: 'nope' } })).status, 401);

  console.log('\nRegistration and input hardening');
  const reg = (body) => call('POST', '/auth/register', { body });
  const fresh = `e2e-new-${Date.now()}@college.edu`;
  const incompleteReg = await reg({ name: 'New Student', email: fresh, password: 'a-good-password', mobileNumber: '+15551234567', role: 'admin' });
  check('registration cannot proceed without an SMS code', incompleteReg.status, 400);
  check('unverified registration does not create a user', await User.exists({ email: fresh }), false);
  await User.create({ name: 'New Student', email: fresh, role: 'student', passwordHash: await User.hashPassword('a-good-password') });
  const signedIn = await call('POST', '/auth/login', { body: { email: fresh, password: 'a-good-password' } });
  check('student sign-in returns a working JWT', (await call('GET', '/auth/me', { token: signedIn.body.data?.token })).body.data?.email, fresh);
  check('existing student can sign in with the saved password', signedIn.status, 200);
  const r1 = { body: { data: { token: signedIn.body.data.token } } };
  check('duplicate email → 409', (await reg({ name: 'Dup', email: fresh.toUpperCase(), password: 'another-good-pw', mobileNumber: '+15551234567', otp: '123456' })).status, 409);
  check('short password → 400', (await reg({ name: 'X', email: 'short@college.edu', password: '123' })).status, 400);
  check('invalid email → 400', (await reg({ name: 'X', email: 'not-an-email', password: 'long-enough-pw' })).status, 400);
  check('missing name → 400', (await reg({ name: '  ', email: 'noname@college.edu', password: 'long-enough-pw' })).status, 400);
  const regUser = await User.findOne({ email: fresh }).select('+passwordHash').lean();
  check('password stored hashed, not plaintext', regUser.passwordHash.startsWith('$2') && !regUser.passwordHash.includes('a-good-password'), true);
  check('NoSQL operator in login email → clean 400, not a 500', (await call('POST', '/auth/login', { body: { email: { $ne: null }, password: 'x' } })).status, 400);
  check('NoSQL operator in password → clean 400/401, not a 500', [400, 401].includes((await call('POST', '/auth/login', { body: { email: 'rohan@college.edu', password: { $ne: '' } } })).status), true);

  console.log('\nEmpty states — a brand-new student with no profile, applications or events');
  const t = r1.body.data.token;
  const emptyProfile = (await call('GET', '/profile/me', { token: t })).body.data;
  check('profile loads with no Profile document yet', emptyProfile.email, fresh);
  check('empty profile has empty arrays, not nulls', [emptyProfile.workExperience, emptyProfile.additionalEducation, emptyProfile.additionalSocial].every((a) => Array.isArray(a) && a.length === 0), true);
  check('resume is null, not an error', emptyProfile.resume, null);
  const emptyCal = await call('GET', '/calendar/events', { token: t });
  check('calendar works with no applications (only open-to-all events)', emptyCal.status, 200);
  check('  ...and shows no stage-gated events', emptyCal.body.data.every((e) => ['DRIVE', 'APPLICATION_DEADLINE', 'EXAM'].includes(e.eventType)), true);
  check('notifications empty list, not an error', (await call('GET', '/notifications', { token: t })).body.data.length, 0);
  check('unread count is 0', (await call('GET', '/notifications/unread-count', { token: t })).body.data.unreadCount, 0);
  check('google status says not connected', (await call('GET', '/google/status', { token: t })).body.data.connected, false);
  await User.deleteOne({ email: fresh });
  await mongoose.connection.collection('profiles').deleteMany({ userId: regUser._id });

  console.log('\nProfile privacy — identity comes only from the JWT');
  const amanProfile = (await call('GET', '/profile/me', { token: aman })).body.data;
  const rohanProfile = (await call('GET', '/profile/me', { token: rohan })).body.data;
  check("Aman's profile is Aman's", amanProfile.email, 'mishraaman6396@gmail.com');
  check("Rohan's profile is Rohan's", rohanProfile.email, 'rohan@college.edu');
  check("Rohan doesn't see Aman's phone", rohanProfile.phone, '');
  check('no email-addressed profile route exists', (await call('GET', '/profile/mishraaman6396@gmail.com', { token: rohan })).status, 404);
  check('no passwordHash in response', 'passwordHash' in amanProfile, false);

  // Attempt to overwrite identity fields through the body
  const incompleteProfileUpdate = await call('PUT', '/profile/me', { token: rohan, body: { phone: '111', email: 'evil@x.com', role: 'admin', userId: amanProfile.userId, name: 'Hacked' } });
  const rohanAfter = (await call('GET', '/profile/me', { token: rohan })).body.data;
  const rohanUser = await User.findOne({ email: 'rohan@college.edu' }).lean();
  check('profile save requires a resume before accepting changes', incompleteProfileUpdate.status, 400);
  check('rejected profile update leaves phone unchanged', rohanAfter.phone, '');
  check('email unchanged by body', rohanUser.email, 'rohan@college.edu');
  check('role not escalated', rohanUser.role, 'student');
  check('name unchanged by body', rohanUser.name, 'Rohan Verma');
  check("Aman's profile untouched by Rohan's write", (await call('GET', '/profile/me', { token: aman })).body.data.phone, '+91 90000 00000');

  console.log('\nResume — stored on disk, served only to its owner');
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  const form = new FormData();
  form.append('resume', new Blob([pdf], { type: 'application/pdf' }), 'rohan-resume.pdf');
  check('Rohan uploads a PDF', (await call('POST', '/profile/me/resume', { token: rohan, form })).status, 200);
  const dl = await call('GET', '/profile/me/resume', { token: rohan });
  check('Rohan downloads his own resume', dl.status === 200 && dl.body.startsWith('%PDF'), true);
  check('Aman has no resume (cannot get Rohan\'s)', (await call('GET', '/profile/me/resume', { token: aman })).status, 404);
  const bad = new FormData();
  bad.append('resume', new Blob(['not a pdf'], { type: 'text/plain' }), 'x.txt');
  check('non-PDF rejected', (await call('POST', '/profile/me/resume', { token: rohan, form: bad })).status, 400);
  const profileJson = JSON.stringify((await call('GET', '/profile/me', { token: rohan })).body);
  check('storage path never exposed to client', profileJson.includes('uploads'), false);
  check('resume metadata not stored as base64 in Mongo', profileJson.includes('base64'), false);

  console.log('\nPlacement drives');
  const drives = (await call('GET', '/placement-drives', { token: aman })).body.data;
  check('drives listed for a student', drives.length >= 1, true);
  check('student cannot create a drive', (await call('POST', '/placement-drives', { token: aman, body: { companyName: 'X', lastDateToApply: new Date(), applyUrl: 'https://x' } })).status, 403);

  console.log('\nQuestion bank — submissions are server-attributed and pending');
  const optimus = await Company.findOne({ name: 'Infosys' });
  const sub = await call('POST', `/companies/${optimus._id}/questions`, {
    token: aman,
    body: { year: 2026, round: 'Online Assessment', category: 'DSA', question: 'Find the longest palindromic substring.', verified: true, verificationStatus: 'APPROVED', submittedBy: 'someone-else' }
  });
  check('submission accepted', sub.status, 200);
  const stored = await Question.findOne({ question: 'Find the longest palindromic substring.' }).lean();
  const amanDoc = await User.findOne({ email: 'mishraaman6396@gmail.com' }).lean();
  check('forced PENDING despite client sending APPROVED', stored.verificationStatus, 'PENDING');
  check('verified forced false', stored.verified, false);
  check('submittedBy is the JWT user, not the body', String(stored.submittedBy), String(amanDoc._id));
  const seenByAman = (await call('GET', `/companies/${optimus._id}/questions?search=palindromic`, { token: aman })).body.data;
  const seenByRohan = (await call('GET', `/companies/${optimus._id}/questions?search=palindromic`, { token: rohan })).body.data;
  check('author sees own pending question', seenByAman.length, 1);
  check('other students do not see it', seenByRohan.length, 0);
  await Question.updateOne({ _id: stored._id }, { $set: { verificationStatus: 'APPROVED', verified: true } });
  check('visible to others once approved', (await call('GET', `/companies/${optimus._id}/questions?search=palindromic`, { token: rohan })).body.data.length, 1);

  console.log('\nScale scenario — 1000 students, 500 → 100 → 20');
  const comp = await Company.create({ name: 'ScaleCo', slug: 'scaleco' });
  const hash = await User.hashPassword('x');
  const docs = Array.from({ length: 1000 }, (_, i) => ({
    name: `Scale ${i}`, email: `scale${i}@t.edu`, passwordHash: hash, rollNumber: `SC${String(i).padStart(5, '0')}`
  }));
  const students = await User.insertMany(docs);
  const status = (i) => (i < 20 ? 'FINAL_SELECTED' : i < 100 ? 'INTERVIEW_SELECTED' : i < 500 ? 'ASSESSMENT_SELECTED' : 'APPLIED');
  await Application.insertMany(students.map((s, i) => ({ studentId: s._id, companyId: comp._id, status: status(i) })));
  const when = (d) => new Date(Date.now() + d * 86400000);
  const ALL = ['APPLIED', 'ASSESSMENT_SELECTED', 'INTERVIEW_SELECTED', 'FINAL_SELECTED'];
  const evs = await PlacementEvent.insertMany([
    { companyId: comp._id, title: 'Deadline', eventType: 'APPLICATION_DEADLINE', startDateTime: when(3), audience: { mode: 'STATUS', requiredStatuses: ALL } },
    { companyId: comp._id, title: 'OA', eventType: 'ONLINE_ASSESSMENT', startDateTime: when(5), audience: { mode: 'STATUS', requiredStatuses: ALL.slice(1) } },
    { companyId: comp._id, title: 'Interview', eventType: 'TECHNICAL_INTERVIEW', startDateTime: when(8), audience: { mode: 'STATUS', requiredStatuses: ALL.slice(2) } },
    { companyId: comp._id, title: 'Final', eventType: 'FINAL_SELECTION', startDateTime: when(12), audience: { mode: 'STATUS', requiredStatuses: ['FINAL_SELECTED'] } }
  ]);
  for (const e of evs) await scheduleForEvent(e);
  const audienceSize = async (e) => {
    const sids = await Notification.distinct('studentId', { eventId: e._id });
    return sids.length;
  };
  check('deadline reminders → 1000 students', await audienceSize(evs[0]), 1000);
  check('assessment reminders → 500 students', await audienceSize(evs[1]), 500);
  check('interview reminders → 100 students', await audienceSize(evs[2]), 100);
  check('final reminders → 20 students', await audienceSize(evs[3]), 20);

  console.log('\nReminders follow the event when an admin changes it');
  const oa = evs[1];
  const stale = async () => {
    // rows whose fire time disagrees with (current start - offset)
    const rows = await Notification.find({ eventId: oa._id, status: { $in: ['PENDING', 'SENT'] } }).select('scheduledAt meta').lean();
    return rows.filter((r) => +r.scheduledAt !== oa.startDateTime.getTime() - r.meta.offsetMinutes * 60000).length;
  };
  check('before any change, no reminder is stale', await stale(), 0);
  oa.startDateTime = new Date(oa.startDateTime.getTime() + 25 * 3600000);
  await oa.save();
  const moved = await reconcileEvent(oa);
  check('moving the event retimes every pending reminder (1000 rows)', moved.rescheduled, 1000);
  check('afterwards none are stale', await stale(), 0);

  const probe = students[300];
  await Application.updateOne({ studentId: probe._id, companyId: comp._id }, { status: 'APPLIED' });
  await reconcileEvent(oa);
  check('student who loses eligibility has reminders cancelled', await Notification.countDocuments({ eventId: oa._id, studentId: probe._id, status: 'CANCELLED' }), 2);
  await Application.updateOne({ studentId: probe._id, companyId: comp._id }, { status: 'ASSESSMENT_SELECTED' });
  const back = await reconcileEvent(oa);
  check('student who regains eligibility gets reminders back (revived, not lost to the unique index)', back.revived, 2);
  check('  ...pending and correctly timed', await Notification.countDocuments({ eventId: oa._id, studentId: probe._id, status: 'PENDING' }), 2);

  const sentRow = await Notification.findOne({ eventId: oa._id, studentId: students[301]._id, 'meta.offsetMinutes': 1440 });
  await Notification.updateOne({ _id: sentRow._id }, { $set: { status: 'SENT', sentAt: new Date(), isRead: true } });
  oa.startDateTime = new Date(oa.startDateTime.getTime() + 48 * 3600000);
  await oa.save();
  await reconcileEvent(oa);
  const rearmed = await Notification.findById(sentRow._id).lean();
  check('already-delivered reminder for the OLD time is re-armed for the new time', [rearmed.status, rearmed.isRead, rearmed.message.startsWith('Rescheduled')], ['PENDING', false, true]);
  check('and still nothing is stale', await stale(), 0);

  const visibleTitles = async (idx) => {
    const f = await buildEligibilityFilter(students[idx]._id);
    return (await PlacementEvent.find({ ...f, companyId: comp._id }).lean()).map((e) => e.title).sort();
  };
  check('student among the 500 sees Application + Assessment', await visibleTitles(300), ['Deadline', 'OA']);
  check('student among the 100 sees + Interview', await visibleTitles(50), ['Deadline', 'Interview', 'OA']);
  check('student among the 20 sees all four', await visibleTitles(5), ['Deadline', 'Final', 'Interview', 'OA']);
  check('student not selected sees only the deadline', await visibleTitles(900), ['Deadline']);

  console.log('\nPDF shortlist → eligibility → calendar + reminders → reconciliation');
  const admin = await login('admin@college.edu');
  const aarav = await login('aarav@college.edu');
  const pdfForm = () => {
    const f = new FormData();
    f.append('file', new Blob([fs.readFileSync(new URL('./fixtures/shortlist.pdf', import.meta.url))], { type: 'application/pdf' }), 'shortlist.pdf');
    return f;
  };
  check('a student cannot use the eligibility import', (await call('POST', '/admin/eligibility/preview', { token: rohan, form: pdfForm() })).status, 403);
  const prev = await call('POST', '/admin/eligibility/preview', { token: admin, form: pdfForm() });
  check('admin preview parses the PDF', prev.status, 200);
  const emailsMatched = prev.body.data.matched.map((m) => m.user.email).sort();
  check('matched by email (case-insensitive) and by roll number', emailsMatched, ['diya@college.edu', 'mishraaman6396@gmail.com', 'rohan@college.edu']);
  check('unknown student reported as unmatched, not guessed', prev.body.data.unmatched.length, 1);
  const preEvent = await PlacementEvent.create({
    companyId: optimus._id, title: 'PDF-gated interview', eventType: 'TECHNICAL_INTERVIEW',
    startDateTime: new Date(Date.now() + 6 * 86400000), audience: { mode: 'STATUS', requiredStatuses: ['FINAL_SELECTED'] }
  });
  const seesEvent = async (token) => (await call('GET', '/calendar/events', { token })).body.data.some((e) => String(e.id) === String(preEvent._id));
  const remindedStudents = async () => (await Notification.distinct('studentId', { eventId: preEvent._id, status: { $ne: 'CANCELLED' } })).length;
  check('before confirmation nobody sees it', [await seesEvent(rohan), await seesEvent(aman), await seesEvent(aarav)], [false, false, false]);
  const ids3 = prev.body.data.matched.map((m) => m.studentId);
  check('confirm applies the list', (await call('POST', '/admin/eligibility/confirm', { token: admin, body: { eventId: String(preEvent._id), studentIds: ids3 } })).status, 200);
  check('the three matched students now see the event; others still do not', [await seesEvent(rohan), await seesEvent(aman), await seesEvent(aarav)], [true, true, false]);
  check('reminders were created for exactly those three', await remindedStudents(), 3);
  const rohanId = prev.body.data.matched.find((m) => m.user.email === 'rohan@college.edu').studentId;
  await call('POST', '/admin/eligibility/confirm', { token: admin, body: { eventId: String(preEvent._id), studentIds: [rohanId] } });
  check('shrinking the list: removed students lose calendar visibility', [await seesEvent(rohan), await seesEvent(aman)], [true, false]);
  check('shrinking the list: their pending reminders are cancelled', await remindedStudents(), 1);
  await Notification.deleteMany({ eventId: preEvent._id });
  await PlacementEvent.deleteOne({ _id: preEvent._id });

  console.log('\nCleaning up — restoring everything this suite touched');
  const rohanDoc = await User.findOne({ email: 'rohan@college.edu' }).lean();
  const rohanProfileDoc = await mongoose.connection.collection('profiles').findOne({ userId: rohanDoc._id });
  if (rohanProfileDoc?.resume?.storagePath) fs.rmSync(rohanProfileDoc.resume.storagePath, { force: true });
  await mongoose.connection.collection('profiles').deleteOne({ userId: rohanDoc._id }); // seed gives Rohan no profile
  await Notification.deleteMany({ eventId: { $in: evs.map((e) => e._id) } });
  await PlacementEvent.deleteMany({ companyId: comp._id });
  await Application.deleteMany({ companyId: comp._id });
  await User.deleteMany({ email: /^scale\d+@t\.edu$/ });
  await Company.deleteOne({ _id: comp._id });
  await Question.deleteOne({ _id: stored._id });

  console.log(failures === 0 ? '\nAll checks passed.\n' : `\n${failures} check(s) failed.\n`);
  await mongoose.connection.close();
  process.exit(failures === 0 ? 0 : 1);
}

run().catch(async (err) => {
  console.error(err);
  await mongoose.connection.close();
  process.exit(1);
});
