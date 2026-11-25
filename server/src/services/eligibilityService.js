import mongoose from 'mongoose';
import Application from '../models/Application.js';
import User from '../models/User.js';
import PlacementEvent from '../models/PlacementEvent.js';

/**
 * Single source of truth for "who can see this event".
 * Used by the calendar query AND by the reminder scheduler, so a student can
 * never receive a reminder for an event they cannot see, and vice versa.
 */

/**
 * Builds a Mongo filter returning only the events a given student may see.
 * Runs as one query: no per-event loop, no data leaving the DB unfiltered.
 */
export async function buildEligibilityFilter(studentId) {
  const apps = await Application.find({ studentId }).select('companyId status').lean();

  // companyId -> status, for the STATUS-mode branch
  const statusClauses = apps.map((a) => ({
    companyId: a.companyId,
    'audience.mode': 'STATUS',
    'audience.requiredStatuses': a.status
  }));

  return {
    $or: [
      { 'audience.mode': 'ALL' },
      { eligibleStudents: new mongoose.Types.ObjectId(studentId) },
      ...statusClauses
    ]
  };
}

/** True if this one student may see this one event. */
export async function isEligible(event, studentId) {
  if (event.audience?.mode === 'ALL') return true;

  const sid = studentId.toString();
  if ((event.eligibleStudents || []).some((id) => id.toString() === sid)) return true;

  if (event.audience?.mode === 'STATUS' && event.audience.requiredStatuses?.length) {
    const app = await Application.findOne({ studentId, companyId: event.companyId })
      .select('status')
      .lean();
    return !!app && event.audience.requiredStatuses.includes(app.status);
  }
  return false;
}

/**
 * Expands an event into the concrete list of student ids that should receive it.
 * This is what the reminder scheduler fans out over.
 */
export async function resolveAudience(event) {
  const ids = new Set((event.eligibleStudents || []).map((id) => id.toString()));

  if (event.audience?.mode === 'ALL') {
    // ALL means every student — the same set buildEligibilityFilter/isEligible
    // show the event to. Resolving it from Applications instead would put the
    // event on a student's calendar but skip their reminders, push and Google sync.
    const students = await User.find({ role: 'student' }).select('_id').lean();
    students.forEach((u) => ids.add(u._id.toString()));
  }

  if (event.audience?.mode === 'STATUS' && event.audience.requiredStatuses?.length) {
    const matching = await Application.find({
      companyId: event.companyId,
      status: { $in: event.audience.requiredStatuses }
    })
      .select('studentId')
      .lean();
    matching.forEach((a) => ids.add(a.studentId.toString()));
  }

  return [...ids].map((id) => new mongoose.Types.ObjectId(id));
}

/** All upcoming events a student is eligible for — used by Google "sync all". */
export async function upcomingEligibleEvents(studentId, { limit = 200 } = {}) {
  const filter = await buildEligibilityFilter(studentId);
  return PlacementEvent.find({
    ...filter,
    status: { $ne: 'CANCELLED' },
    startDateTime: { $gte: new Date() }
  })
    .sort({ startDateTime: 1 })
    .limit(limit)
    .populate('companyId', 'name logo slug');
}
