import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import PlacementEvent from '../models/PlacementEvent.js';
import Application from '../models/Application.js';
import Company from '../models/Company.js';
import User from '../models/User.js';
import { onEventUpdated, onEventCancelled, onEligibilityChanged } from '../services/audienceSyncService.js';
import { notifyStatusChange } from '../services/notificationService.js';

/**
 * Stands in for the Admin portal while it is being built, so you can exercise
 * Google Calendar / reminder / eligibility reconciliation by hand. It calls the
 * SAME service functions an admin controller must call — nothing here is special-cased.
 *
 *   npm run admin -- list [company]
 *   npm run admin -- move   "<title regex>" <hours>            shift an event later (or earlier, negative)
 *   npm run admin -- cancel "<title regex>"                    cancel an event
 *   npm run admin -- status <student-email> <company> <STATUS> change a student's stage
 *                                                              (APPLIED|SHORTLISTED|ASSESSMENT_SELECTED|INTERVIEW_SELECTED|FINAL_SELECTED|REJECTED)
 */
const [cmd, ...args] = process.argv.slice(2);
const fmt = (d) => new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

async function findEvent(pattern) {
  const matches = await PlacementEvent.find({ title: new RegExp(pattern, 'i'), status: { $ne: 'CANCELLED' } })
    .populate('companyId', 'name').sort({ startDateTime: 1 });
  if (matches.length === 0) throw new Error(`No active event matches /${pattern}/. Try: npm run admin -- list`);
  if (matches.length > 1) {
    console.log('More than one event matches — be more specific:');
    matches.forEach((e) => console.log(`  ${e.companyId?.name} · ${e.title} · ${fmt(e.startDateTime)}`));
    process.exit(1);
  }
  return matches[0];
}

async function main() {
  await connectDB(process.env.MONGO_URI);

  if (cmd === 'list') {
    const query = {};
    if (args[0]) { const c = await Company.findOne({ name: new RegExp(`^${args[0]}$`, 'i') }); query.companyId = c?._id; }
    const events = await PlacementEvent.find(query).populate('companyId', 'name').sort({ startDateTime: 1 });
    events.forEach((e) => console.log(`${e.status.padEnd(10)} ${fmt(e.startDateTime).padEnd(22)} ${(e.companyId?.name || '').padEnd(12)} ${e.title}`));
  } else if (cmd === 'move') {
    const [pattern, hours] = args;
    const event = await findEvent(pattern);
    const delta = Number(hours) * 3600000;
    const before = fmt(event.startDateTime);
    event.startDateTime = new Date(event.startDateTime.getTime() + delta);
    if (event.endDateTime) event.endDateTime = new Date(event.endDateTime.getTime() + delta);
    await event.save();
    const result = await onEventUpdated(event);
    console.log(`Moved "${event.title}": ${before} → ${fmt(event.startDateTime)}`);
    console.log(`Google: ${result.google.synced} synced (patched in place, no duplicates)  |  reminders retimed: ${result.reminders.rescheduled}, new: ${result.reminders.inserted}`);
  } else if (cmd === 'cancel') {
    const event = await findEvent(args[0]);
    event.status = 'CANCELLED';
    await event.save();
    const result = await onEventCancelled(event);
    console.log(`Cancelled "${event.title}". Google events removed: ${result.google.removed} | pending reminders cancelled: ${result.reminders.cancelled}`);
  } else if (cmd === 'status') {
    const [email, companyName, status] = args;
    const student = await User.findOne({ email: email?.toLowerCase() });
    const company = await Company.findOne({ name: new RegExp(`^${companyName}$`, 'i') });
    if (!student || !company || !status) throw new Error('Usage: status <student-email> <company> <STATUS>');
    const app = await Application.findOneAndUpdate(
      { studentId: student._id, companyId: company._id },
      { $set: { status }, $push: { statusHistory: { status, changedAt: new Date(), note: 'simulate-admin' } },
        $setOnInsert: { studentId: student._id, companyId: company._id } },
      { upsert: true, new: true }
    );
    await notifyStatusChange(app);
    const upcoming = await PlacementEvent.find({ companyId: company._id, startDateTime: { $gte: new Date() }, status: { $ne: 'CANCELLED' } });
    let google = 0, removed = 0, cancelled = 0, added = 0, revived = 0;
    for (const ev of upcoming) {
      const r = await onEligibilityChanged(ev);
      google += r.google.synced; removed += r.google.removed || 0;
      cancelled += r.reminders.cancelled || 0; added += r.reminders.inserted || 0; revived += r.reminders.revived || 0;
    }
    console.log(`${student.name} is now ${status} at ${company.name}. Reconciled ${upcoming.length} upcoming event(s):`);
    console.log(`  reminders new ${added} / revived ${revived} / cancelled ${cancelled}   |   Google synced ${google} / removed ${removed}`);
  } else {
    console.log('Commands: list [company] | move "<title>" <hours> | cancel "<title>" | status <email> <company> <STATUS>');
  }
  await mongoose.connection.close();
}
main().catch(async (e) => { console.error(e.message); await mongoose.connection.close(); process.exit(1); });
