import Notification from '../models/Notification.js';
import Company from '../models/Company.js';
import User from '../models/User.js';
import PlacementDrive from '../models/PlacementDrive.js';
import { resolveAudience } from './eligibilityService.js';
import { sendToStudent } from './pushNotificationService.js';
import { deliverNotificationEmails } from './emailNotificationService.js';

const fmt = (d) =>
  new Date(d).toLocaleString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short',
    hour: 'numeric', minute: '2-digit', hour12: true
  });

/** Insert many notifications, silently skipping ones that already exist. */
export async function createMany(docs) {
  if (!docs.length) return { inserted: 0, docs: [] };
  try {
    const res = await Notification.insertMany(docs, { ordered: false });
    return { inserted: res.length, docs: res };
  } catch (err) {
    // Duplicate-key errors are expected and harmless: the unique index is what
    // makes the scheduler idempotent.
    if (err.writeErrors) return { inserted: err.insertedDocs?.length || 0, docs: err.insertedDocs || [] };
    throw err;
  }
}

/**
 * Pushes a just-created, already-SENT notification to the student's devices
 * immediately (status-change and event-audience notifications skip the
 * PENDING → dispatchDue path since they fire the moment they're created).
 * Never throws — a push failure must not roll back the in-app notification.
 */
export async function pushImmediately(docs) {
  if (!docs.length) return;
  const studentIds = [...new Set(docs.map((d) => d.studentId.toString()))];
  const users = await User.find({ _id: { $in: studentIds } }).select('notificationPreferences').lean();
  const enabled = new Set(
    users.filter((u) => u.notificationPreferences?.push !== false).map((u) => u._id.toString())
  );

  await Promise.all([
    deliverNotificationEmails(docs),
    ...docs.map(async (n) => {
      const sid = n.studentId.toString();
      if (!enabled.has(sid)) {
        return Notification.updateOne({ _id: n._id }, { $set: { 'channels.push': 'SKIPPED' } }).catch(() => {});
      }
      const result = await sendToStudent(n.studentId, {
        title: n.title,
        body: n.message,
        tag: n.eventId ? `event-${n.eventId}` : `notif-${n._id}`,
        url: n.eventId ? `/portal/calendar?event=${n.eventId}` : '/portal/notifications'
      }).catch(() => ({ sent: 0, skipped: true }));
      return Notification.updateOne(
        { _id: n._id },
        { $set: { 'channels.push': result.skipped ? 'SKIPPED' : result.sent > 0 ? 'SENT' : 'FAILED' } }
      ).catch(() => {});
    })
  ]);
}

/** Announce an admin-published opening to every student, including students who have not applied yet. */
export async function notifyNewDrive(drive, company) {
  const students = await User.find({ role: 'student' }).select('_id').lean();
  const role = drive.jobRole || drive.designation;
  const message = `${company?.name || 'A company'} has posted a new placement opening${role ? ` for ${role}` : ''}. Apply by ${fmt(drive.lastDateToApply)}.`;
  const now = new Date();
  const { inserted, docs } = await createMany(students.map((student) => ({
    studentId: student._id,
    companyId: company?._id || drive.companyId,
    driveId: drive._id,
    type: 'GENERAL',
    title: `New job opening: ${company?.name || 'Placement drive'}`,
    message,
    scheduledAt: now,
    sentAt: now,
    status: 'SENT',
    channels: { inApp: 'SENT', push: 'PENDING' },
    meta: { isDriveAnnouncement: true }
  })));
  await pushImmediately(docs);
  return { inserted };
}

/** Give a newly registered student the currently open drives already announced to existing students. */
export async function ensureStudentDriveAnnouncements(studentId) {
  const now = new Date();
  const drives = await PlacementDrive.find({})
    .populate('companyId', 'name')
    .lean();
  if (!drives.length) return { inserted: 0, docs: [] };
  const driveIds = drives.map((drive) => drive._id);
  const companyIds = drives.map((drive) => drive.companyId?._id || drive.companyId).filter(Boolean);
  const titles = drives.map((drive) => `New job opening: ${drive.companyId?.name || 'Placement drive'}`);
  const existing = await Notification.find({
    studentId,
    type: 'GENERAL',
    $or: [
      { driveId: { $in: driveIds } },
      { companyId: { $in: companyIds }, title: { $in: titles } }
    ]
  }).select('driveId companyId title meta').lean();
  const existingDriveIds = new Set(existing.filter((notice) => notice.meta?.isDriveAnnouncement).map((notice) => String(notice.driveId)));
  const existingCompanyTitles = new Set(existing.map((notice) => `${String(notice.companyId)}|${notice.title}`));
  const docs = [];
  for (const drive of drives) {
    const company = drive.companyId;
    const title = `New job opening: ${company?.name || 'Placement drive'}`;
    const role = drive.jobRole || drive.designation;
    const message = `${company?.name || 'A company'} has posted a new placement opening${role ? ` for ${role}` : ''}. Apply by ${fmt(drive.lastDateToApply)}.${drive.status === 'Closed' || new Date(drive.lastDateToApply) < now ? ' This drive is now closed.' : ''}`;
    if (existingDriveIds.has(String(drive._id)) || existingCompanyTitles.has(`${String(company?._id || company)}|${title}`)) continue;
    docs.push({
      studentId,
      companyId: company?._id || company,
      driveId: drive._id,
      type: 'GENERAL',
      title,
      message,
      scheduledAt: now,
      sentAt: now,
      status: 'SENT',
      channels: { inApp: 'SENT', push: 'SKIPPED' },
      meta: { isDriveAnnouncement: true }
    });
  }
  return createMany(docs);
}

/**
 * Immediate, non-reminder notification: shortlisting, results, final selection.
 * Called by the Admin portal when it changes an application's status.
 */
export async function notifyStatusChange(application, customMessage = '') {
  const company = await Company.findById(application.companyId).select('name').lean();
  const name = company?.name || 'the company';

  const copy = {
    SHORTLISTED: {
      type: 'INTERVIEW_SHORTLISTED',
      title: `Shortlisted by ${name}`,
      message: `Your resume cleared screening at ${name}. Watch your calendar for the next round.`
    },
    ASSESSMENT_SELECTED: {
      type: 'INTERVIEW_SHORTLISTED',
      title: `${name} online assessment unlocked`,
      message: `You have been selected for the ${name} online assessment. The date is now on your calendar.`
    },
    INTERVIEW_SELECTED: {
      type: 'INTERVIEW_SHORTLISTED',
      title: `Interview round at ${name}`,
      message: `You cleared the ${name} assessment and have moved to the interview round.`
    },
    FINAL_SELECTED: {
      type: 'FINAL_SELECTION',
      title: `You have an offer from ${name}`,
      message: `Congratulations — ${name} has selected you. Check the placement cell for offer formalities.`
    },
    REJECTED: {
      type: 'RESULT',
      title: `${name} result announced`,
      message: `The ${name} process has concluded for you. Other drives are open on your calendar.`
    }
  }[application.status];

  if (!copy) return { inserted: 0 };

  const { inserted, docs } = await createMany([
    {
      studentId: application.studentId,
      companyId: application.companyId,
      driveId: application.driveId || null,
      eventId: null,
      ...copy,
      ...(String(customMessage || '').trim() ? { message:String(customMessage).trim() } : {}),
      scheduledAt: new Date(),
      sentAt: new Date(),
      status: 'SENT',
      channels: { inApp: 'SENT', push: 'PENDING' }
    }
  ]);
  await pushImmediately(docs);
  return { inserted };
}

/** Result / final-selection fan-out for a whole event (e.g. a results announcement). */
export async function notifyEventAudience(event, { type, title, message }) {
  const students = await resolveAudience(event);
  const { inserted, docs } = await createMany(
    students.map((studentId) => ({
      studentId,
      companyId: event.companyId,
      eventId: event._id,
      type,
      title,
      message: message || `${event.title} — ${fmt(event.startDateTime)}`,
      scheduledAt: new Date(),
      sentAt: new Date(),
      status: 'SENT',
      channels: { inApp: 'SENT', push: 'PENDING' },
      meta: { offsetMinutes: null }
    }))
  );
  await pushImmediately(docs);
  return { inserted };
}

export const formatWhen = fmt;
