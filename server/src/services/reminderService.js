import cron from 'node-cron';
import Notification from '../models/Notification.js';
import PlacementEvent from '../models/PlacementEvent.js';
import Company from '../models/Company.js';
import User from '../models/User.js';
import { resolveAudience } from './eligibilityService.js';
import { createMany, formatWhen } from './notificationService.js';
import { sendToStudent } from './pushNotificationService.js';
import { deliverNotificationEmails } from './emailNotificationService.js';
import { REMINDER_TYPE_BY_EVENT, DEFAULT_REMINDER_OFFSETS } from '../config/constants.js';

const minus = (date, minutes) => new Date(new Date(date).getTime() - minutes * 60000);

const offsetLabel = (m) =>
  m >= 1440 ? `${Math.round(m / 1440)} day${m >= 2880 ? 's' : ''} to go` : `Starts in ${Math.round(m / 60)} hours`;

const reminderMessage = (event, offsetMinutes) =>
  `${offsetLabel(offsetMinutes)}. ${formatWhen(event.startDateTime)}${event.location ? ` · ${event.location}` : ''}`;

/**
 * Materialise reminder rows for one event, for exactly the students who are
 * eligible for it. Idempotent — the unique index on
 * (studentId, eventId, type, offsetMinutes) absorbs repeat runs.
 */
export async function scheduleForEvent(eventOrId) {
  const event =
    typeof eventOrId === 'object' && eventOrId._id
      ? eventOrId
      : await PlacementEvent.findById(eventOrId);

  if (!event || event.status === 'CANCELLED' || !event.reminderSettings?.enabled) {
    return { inserted: 0 };
  }

  const company = await Company.findById(event.companyId).select('name').lean();
  const students = await resolveAudience(event);
  const offsets = event.reminderSettings.offsets?.length
    ? event.reminderSettings.offsets
    : DEFAULT_REMINDER_OFFSETS;
  const type = REMINDER_TYPE_BY_EVENT[event.eventType] || 'GENERAL';

  const docs = [];
  for (const offsetMinutes of offsets) {
    const scheduledAt = minus(event.startDateTime, offsetMinutes);
    if (scheduledAt <= new Date()) continue; // too late to be useful

    for (const studentId of students) {
      docs.push({
        studentId,
        companyId: event.companyId,
        eventId: event._id,
        type,
        title: `${company?.name || 'Placement'} — ${event.title}`,
        message: reminderMessage(event, offsetMinutes),
        scheduledAt,
        status: 'PENDING',
        meta: { offsetMinutes }
      });
    }
  }
  return createMany(docs);
}

/**
 * Re-run after an admin edits a roster or a student's status changes.
 * Adds reminders for newcomers, cancels PENDING ones for students who dropped
 * out. Already-sent notifications are left alone — you cannot unsend a message.
 */
export async function reconcileEvent(eventOrId) {
  const event =
    typeof eventOrId === 'object' && eventOrId._id
      ? eventOrId
      : await PlacementEvent.findById(eventOrId);
  if (!event) return { inserted: 0, cancelled: 0, revived: 0, rescheduled: 0 };

  const students = (await resolveAudience(event)).map((id) => id.toString());

  // 1. Anyone who dropped out of the audience loses their not-yet-sent reminders.
  const { modifiedCount: cancelled } = await Notification.updateMany(
    { eventId: event._id, status: 'PENDING', studentId: { $nin: students } },
    { $set: { status: 'CANCELLED' } }
  );

  // 2. Bring existing reminders in line with the event as it is NOW. Without this a
  //    rescheduled event keeps firing reminders relative to its OLD start time —
  //    the unique index (correctly) stops scheduleForEvent from re-inserting them.
  const company = await Company.findById(event.companyId).select('name').lean();
  const title = `${company?.name || 'Placement'} — ${event.title}`;
  const offsets = event.reminderSettings?.offsets?.length ? event.reminderSettings.offsets : DEFAULT_REMINDER_OFFSETS;
  const now = new Date();
  let revived = 0, rescheduled = 0;

  if (event.status !== 'CANCELLED' && event.reminderSettings?.enabled) {
    for (const offsetMinutes of offsets) {
      const scheduledAt = minus(event.startDateTime, offsetMinutes);
      const message = reminderMessage(event, offsetMinutes);
      const mine = { eventId: event._id, studentId: { $in: students }, 'meta.offsetMinutes': offsetMinutes };
      const future = scheduledAt > now;

      // Not yet delivered: just correct the time and text.
      const retimed = await Notification.updateMany(
        { ...mine, status: 'PENDING', $or: [{ scheduledAt: { $ne: scheduledAt } }, { message: { $ne: message } }] },
        { $set: { scheduledAt, message, title } }
      );
      rescheduled += retimed.modifiedCount;

      // Already delivered, but for a different time: the student was told the wrong time,
      // so re-arm it if the corrected reminder is still ahead of us.
      if (future) {
        const rearmed = await Notification.updateMany(
          { ...mine, status: 'SENT', scheduledAt: { $ne: scheduledAt } },
          { $set: { status: 'PENDING', sentAt: null, isRead: false, scheduledAt, title,
                    message: `Rescheduled — ${message}`, 'channels.inApp': 'PENDING', 'channels.push': 'SKIPPED' } }
        );
        rescheduled += rearmed.modifiedCount;
      }

      // Was cancelled when the student lost eligibility, and now has it back.
      if (future) {
        const back = await Notification.updateMany(
          { ...mine, status: 'CANCELLED' },
          { $set: { status: 'PENDING', scheduledAt, message, title, 'channels.inApp': 'PENDING' } }
        );
        revived += back.modifiedCount;
      }
    }
  }

  // 3. Brand-new students in the audience get fresh rows.
  const { inserted } = await scheduleForEvent(event);
  return { inserted, cancelled, revived, rescheduled };
}

/** Event cancelled: pull back every reminder that hasn't fired yet. Already-sent ones stand. */
export async function cancelEvent(eventOrId) {
  const eventId = typeof eventOrId === 'object' && eventOrId._id ? eventOrId._id : eventOrId;
  const { modifiedCount } = await Notification.updateMany(
    { eventId, status: 'PENDING' },
    { $set: { status: 'CANCELLED' } }
  );
  return { cancelled: modifiedCount };
}

/** Reconcile every upcoming event for a company — call after a bulk shortlist upload. */
export async function reconcileCompany(companyId) {
  const events = await PlacementEvent.find({
    companyId,
    startDateTime: { $gte: new Date() },
    status: { $ne: 'CANCELLED' }
  });
  const results = await Promise.all(events.map(reconcileEvent));
  return results.reduce(
    (acc, r) => ({ inserted: acc.inserted + r.inserted, cancelled: acc.cancelled + r.cancelled }),
    { inserted: 0, cancelled: 0 }
  );
}

/**
 * Flip due PENDING reminders to SENT and fan them out over every enabled
 * channel. In-app delivery needs nothing beyond the status flip — the bell
 * polls GET /api/notifications. Browser push is attempted per student,
 * respecting their notificationPreferences.push toggle, and never blocks
 * the in-app delivery if it fails.
 */
export async function dispatchDue() {
  const now = new Date();
  const due = await Notification.find({ status: 'PENDING', scheduledAt: { $lte: now } }).limit(500);
  if (!due.length) return { sent: 0, pushed: 0 };

  await Notification.updateMany(
    { _id: { $in: due.map((n) => n._id) } },
    { $set: { status: 'SENT', sentAt: now, 'channels.inApp': 'SENT' } }
  );

  const emailResult = await deliverNotificationEmails(due);

  const studentIds = [...new Set(due.map((n) => n.studentId.toString()))];
  const prefs = await User.find({ _id: { $in: studentIds } })
    .select('notificationPreferences')
    .lean();
  const pushEnabled = new Set(
    prefs.filter((u) => u.notificationPreferences?.push !== false).map((u) => u._id.toString())
  );

  let pushed = 0;
  await Promise.all(
    due.map(async (n) => {
      const sid = n.studentId.toString();
      if (!pushEnabled.has(sid)) {
        return Notification.updateOne({ _id: n._id }, { $set: { 'channels.push': 'SKIPPED' } });
      }
      const result = await sendToStudent(n.studentId, {
        title: n.title,
        body: n.message,
        tag: n.eventId ? `event-${n.eventId}` : `notif-${n._id}`,
        url: n.eventId ? `/portal/calendar?event=${n.eventId}` : '/portal/notifications'
      });
      if (result.sent > 0) pushed += 1;
      return Notification.updateOne(
        { _id: n._id },
        { $set: { 'channels.push': result.skipped ? 'SKIPPED' : result.sent > 0 ? 'SENT' : 'FAILED' } }
      );
    })
  );

  console.log(`[reminders] delivered ${due.length} in-app, ${pushed} push, ${emailResult.sent} email`);
  return { sent: due.length, pushed, emailed: emailResult.sent };
}

/** Catch events created before the scheduler was running. */
export async function backfillUpcoming() {
  const events = await PlacementEvent.find({
    startDateTime: { $gte: new Date() },
    status: { $ne: 'CANCELLED' },
    'reminderSettings.enabled': true
  });
  let inserted = 0;
  for (const e of events) inserted += (await scheduleForEvent(e)).inserted;
  return { inserted };
}

export function startScheduler() {
  const expression = process.env.REMINDER_CRON || '*/5 * * * *';
  cron.schedule(expression, () => {
    dispatchDue().catch((e) => console.error('[reminders] dispatch failed', e));
  });
  // Hourly top-up so newly-eligible students pick up reminders without a restart.
  cron.schedule('0 * * * *', () => {
    backfillUpcoming().catch((e) => console.error('[reminders] backfill failed', e));
  });
  console.log(`[reminders] scheduler running (${expression})`);
}
