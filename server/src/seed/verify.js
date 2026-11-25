import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import User from '../models/User.js';
import Company from '../models/Company.js';
import PlacementEvent from '../models/PlacementEvent.js';
import Notification from '../models/Notification.js';
import { buildEligibilityFilter, resolveAudience } from '../services/eligibilityService.js';

/**
 * Run after `npm run seed`. Proves the invariant the whole module rests on:
 * a student's calendar and their reminders contain exactly the same events,
 * and a student at an earlier funnel stage sees strictly fewer events.
 *
 *   npm run verify
 */

let failures = 0;
const check = (label, actual, expected) => {
  const pass = actual === expected;
  if (!pass) failures++;
  console.log(`  ${pass ? 'pass' : 'FAIL'}  ${label} — got ${actual}, expected ${expected}`);
};

const eventsFor = async (studentId) => {
  const filter = await buildEligibilityFilter(studentId);
  return PlacementEvent.find(filter).populate('companyId', 'name').lean();
};

async function run() {
  await connectDB(process.env.MONGO_URI);

  const [aarav, diya, rohan] = await Promise.all([
    User.findOne({ email: 'aarav@college.edu' }),
    User.findOne({ email: 'diya@college.edu' }),
    User.findOne({ email: 'rohan@college.edu' })
  ]);
  if (!aarav) throw new Error('Seed data missing. Run `npm run seed` first.');

  const infosys = await Company.findOne({ name: 'Infosys' });

  console.log('\nInfosys funnel — each student sees only their own stage');
  const infosysCount = async (u) =>
    (await eventsFor(u._id)).filter((e) => String(e.companyId._id) === String(infosys._id)).length;

  // Rohan (APPLIED): deadline + results. Diya (ASSESSMENT_SELECTED): + the OA.
  // Aarav (INTERVIEW_SELECTED): + both interviews.
  check('Rohan, applied only', await infosysCount(rohan), 2);
  check('Diya, cleared screening', await infosysCount(diya), 3);
  check('Aarav, interview stage', await infosysCount(aarav), 5);

  console.log('\nOffer event is visible only to the selected student');
  const offer = await PlacementEvent.findOne({ eventType: 'FINAL_SELECTION' });
  const offerAudience = (await resolveAudience(offer)).map(String);
  check('Diya can see the Juspay offer', offerAudience.includes(String(diya._id)), true);
  check('Aarav cannot (rejected)', offerAudience.includes(String(aarav._id)), false);
  check('Rohan cannot (never applied)', offerAudience.includes(String(rohan._id)), false);

  console.log('\nReminders match the calendar exactly — no orphan notifications');
  for (const [name, user] of [['Aarav', aarav], ['Diya', diya], ['Rohan', rohan]]) {
    const visible = new Set((await eventsFor(user._id)).map((e) => String(e._id)));
    const reminded = await Notification.find({
      studentId: user._id,
      eventId: { $ne: null },
      status: { $ne: 'CANCELLED' }
    }).distinct('eventId');
    const orphans = reminded.filter((id) => !visible.has(String(id)));
    check(`${name} has no reminder for an invisible event`, orphans.length, 0);
  }

  console.log('\nOpen drives (audience ALL) reach every student on BOTH calendar and reminders');
  const driveEvents = await PlacementEvent.find({ driveId: { $ne: null } }).lean();
  check('seed contains drive-generated events', driveEvents.length > 0, true);
  for (const [name, user] of [['Aarav', aarav], ['Diya', diya], ['Rohan', rohan]]) {
    const visible = new Set((await eventsFor(user._id)).map((e) => String(e._id)));
    for (const ev of driveEvents) {
      const sees = visible.has(String(ev._id));
      const reminded = (await Notification.countDocuments({ studentId: user._id, eventId: ev._id })) > 0;
      check(`${name}: '${ev.title}' — calendar and reminders agree`, sees === reminded && sees, true);
    }
  }

  console.log(
    failures === 0
      ? '\nAll checks passed.\n'
      : `\n${failures} check(s) failed.\n`
  );
  await mongoose.connection.close();
  process.exit(failures === 0 ? 0 : 1);
}

run().catch(async (err) => {
  console.error(err.message);
  await mongoose.connection.close();
  process.exit(1);
});
