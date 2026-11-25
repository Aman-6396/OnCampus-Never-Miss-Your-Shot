import User from '../models/User.js';
import Company from '../models/Company.js';
import CalendarSync from '../models/CalendarSync.js';
import PlacementEvent from '../models/PlacementEvent.js';
import { resolveAudience, isEligible } from './eligibilityService.js';
import * as gcal from './googleCalendarService.js';

/**
 * This is the automatic side of Google Calendar sync. Nothing in here is
 * triggered by the student clicking a button — it runs whenever an event or
 * an eligibility list changes, which is what makes sync "automatic" per the
 * brief rather than "the student has to remember to click Add every time".
 *
 * Manual "Sync Now" (googleCalendarController.syncAll) calls
 * syncStudentUpcomingEvents and is a recovery path, not the primary flow.
 */

async function isGoogleConnected(userId) {
  const user = await User.findById(userId).select('google.connectedAt').lean();
  return !!user?.google?.connectedAt;
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRetryableGoogleError(error) {
  const status = Number(error?.response?.status || error?.status || error?.code);
  const reason = error?.response?.data?.error?.errors?.[0]?.reason || '';
  return [408, 429, 500, 502, 503, 504].includes(status)
    || ['rateLimitExceeded', 'userRateLimitExceeded', 'backendError', 'internalError'].includes(reason)
    || ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN'].includes(String(error?.code || ''));
}

async function pushEventWithRetry(studentId, event, company) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await gcal.pushEvent(studentId, event, company); }
    catch (error) {
      lastError = error;
      if (attempt === 2 || !isRetryableGoogleError(error)) throw error;
      await pause(300 * (2 ** attempt));
    }
  }
  throw lastError;
}

/**
 * Pushes (creates or patches) one event into one student's Google Calendar,
 * but only if they're actually connected and actually eligible. Silent no-op
 * otherwise — this is meant to be called liberally without the caller having
 * to pre-check either condition.
 */
export async function syncEventForStudent(studentId, event, company) {
  if (!event.googleCalendarEnabled || event.status === 'CANCELLED') return { skipped: 'not-syncable' };
  if (!(await isGoogleConnected(studentId))) return { skipped: 'not-connected' };
  if (!(await isEligible(event, studentId))) return { skipped: 'not-eligible' };

  const resolvedCompany = company || (await Company.findById(event.companyId).select('name').lean());
  try {
    const result = await pushEventWithRetry(studentId, event, resolvedCompany);
    return { synced: true, ...result };
  } catch (err) {
    console.error(`[google-sync] failed to sync event ${event._id} for student ${studentId}:`, err.message);
    return { synced: false, error: err.message };
  }
}

/**
 * Pushes one event to every currently-eligible, Google-connected student.
 * Call this right after creating a PlacementEvent, and again whenever its
 * date/time/description/location changes — pushEvent patches in place for
 * anyone already synced, so this never creates duplicates.
 */
export async function syncEligibleAudience(eventOrId) {
  const event =
    typeof eventOrId === 'object' && eventOrId._id ? eventOrId : await PlacementEvent.findById(eventOrId);
  if (!event) return { attempted: 0, synced: 0 };

  const students = await resolveAudience(event);
  const connected = await User.find({ _id: { $in: students }, 'google.connectedAt': { $exists: true } })
    .select('_id')
    .lean();
  if (!connected.length) return { attempted: 0, synced: 0 };

  const company = await Company.findById(event.companyId).select('name').lean();
  const results = new Array(connected.length);
  let nextIndex = 0;
  const workerCount = Math.min(5, connected.length);
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (nextIndex < connected.length) {
      const index = nextIndex++;
      results[index] = await syncEventForStudent(connected[index]._id, event, company);
    }
  }));
  const failed = results.filter((result) => result.error);
  return { attempted: results.length, synced: results.filter((r) => r.synced).length, failed: failed.length, errors: failed.map(({ error }) => error) };
}

/** Explicit alias — same operation as syncEventForStudent, named for the update case per the spec. */
export const updateGoogleEvent = syncEventForStudent;

/** Removes one event from one student's Google Calendar (ineligibility, cancellation). */
export async function removeGoogleEvent(studentId, eventId) {
  return gcal.deleteEvent(studentId, eventId);
}

/**
 * Reconciles Google sync state for one event against its *current* eligible
 * audience: pushes to newly-eligible connected students, removes the synced
 * copy for anyone who was synced but is no longer eligible. This is the
 * Google-side counterpart to reminderService.reconcileEvent, and should be
 * called alongside it whenever an event's roster/status audience changes.
 */
export async function reconcileEventSync(eventOrId) {
  const event =
    typeof eventOrId === 'object' && eventOrId._id ? eventOrId : await PlacementEvent.findById(eventOrId);
  if (!event) return { synced: 0, removed: 0 };

  const currentlyEligible = new Set((await resolveAudience(event)).map((id) => id.toString()));
  const synced = await CalendarSync.find({ eventId: event._id }).select('studentId').lean();

  let removed = 0;
  await Promise.all(
    synced
      .filter((s) => !currentlyEligible.has(s.studentId.toString()))
      .map(async (s) => {
        await removeGoogleEvent(s.studentId, event._id);
        removed += 1;
      })
  );

  const sync = await syncEligibleAudience(event);
  return { ...sync, removed };
}

/** Event cancelled: pull it out of every student's Google Calendar it reached. */
export async function cancelEventSync(eventOrId) {
  const event =
    typeof eventOrId === 'object' && eventOrId._id ? eventOrId : await PlacementEvent.findById(eventOrId);
  if (!event) return { removed: 0 };

  const synced = await CalendarSync.find({ eventId: event._id }).select('studentId').lean();
  let removed = 0;
  await Promise.all(
    synced.map(async (s) => {
      await removeGoogleEvent(s.studentId, event._id);
      removed += 1;
    })
  );
  return { removed };
}

/**
 * Manual "Sync Now": pushes every upcoming event the student is eligible for.
 * A recovery/refresh action, not how sync is meant to happen day-to-day.
 */
export async function syncStudentUpcomingEvents(studentId) {
  const events = await PlacementEvent.find({
    startDateTime: { $gte: new Date() },
    status: { $ne: 'CANCELLED' },
    googleCalendarEnabled: true
  });

  const eligible = [];
  for (const event of events) {
    if (await isEligible(event, studentId)) eligible.push(event);
  }

  const results = [];
  for (const event of eligible) {
    const company = await Company.findById(event.companyId).select('name').lean();
    results.push({ eventId: event._id, ...(await syncEventForStudent(studentId, event, company)) });
  }
  return { attempted: results.length, synced: results.filter((r) => r.synced).length, results };
}
