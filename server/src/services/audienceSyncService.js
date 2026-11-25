import * as reminderService from './reminderService.js';
import * as googleSync from './googleCalendarSyncService.js';

/**
 * THE centralized integration point for the Admin portal (member 3 and 4).
 *
 * Every place this file's brief calls out — "Admin creates a drive",
 * "Admin uploads a shortlist", "Admin changes a student's status",
 * "Admin cancels an event" — reduces to calling exactly one of the four
 * functions below. None of them are aware of each other's internals;
 * this module is what keeps Calendar, Notifications, Push and Google
 * Calendar all reading the same eligibility decision instead of drifting
 * apart as separate integrations.
 *
 * Usage from the Admin branch:
 *
 *   import { onEventCreated, onEventUpdated, onEligibilityChanged, onEventCancelled }
 *     from '../services/audienceSyncService.js';
 *
 *   // after creating a PlacementEvent
 *   await onEventCreated(event);
 *
 *   // after editing date/time/location/description on an existing event
 *   await onEventUpdated(event);
 *
 *   // after uploading a shortlist, changing an Application.status, or any
 *   // other change to *who* is eligible for an existing event
 *   await onEligibilityChanged(event);
 *
 *   // after cancelling a drive/event
 *   await onEventCancelled(event);
 */

/** New PlacementEvent: schedule reminders and push to Google for whoever is already eligible and connected. */
export async function onEventCreated(event) {
  const [reminderResult, googleResult] = await Promise.allSettled([
    reminderService.scheduleForEvent(event),
    googleSync.syncEligibleAudience(event)
  ]);
  const reminders = reminderResult.status === 'fulfilled' ? reminderResult.value : { error: reminderResult.reason?.message || 'Reminder sync failed' };
  const google = googleResult.status === 'fulfilled' ? googleResult.value : { error: googleResult.reason?.message || 'Google Calendar sync failed' };
  if (google.error || google.failed) console.error(`[google-sync] event ${event._id}:`, google.error || `${google.failed} of ${google.attempted} student syncs failed`);
  return { reminders, google };
}

/** Event details changed (date, time, location, description, round) — no audience change. */
export async function onEventUpdated(event) {
  const [reminderResult, googleResult] = await Promise.allSettled([
    // scheduleForEvent is idempotent (unique index on studentId+eventId+type+offset),
    // so re-running it after a date change simply lays down reminders at the new times.
    reminderService.scheduleForEvent(event),
    // syncEligibleAudience patches the existing Google event in place — no duplicate.
    googleSync.syncEligibleAudience(event)
  ]);
  const reminders = reminderResult.status === 'fulfilled' ? reminderResult.value : { error: reminderResult.reason?.message || 'Reminder update failed' };
  const google = googleResult.status === 'fulfilled' ? googleResult.value : { error: googleResult.reason?.message || 'Google Calendar update failed' };
  if (google.error || google.failed) console.error(`[google-sync] event ${event._id}:`, google.error || `${google.failed} of ${google.attempted} student syncs failed`);
  return { reminders, google };
}

/**
 * Who is eligible changed — a new roster was uploaded, or a student's
 * Application.status moved. Newly-eligible students get reminders and a
 * Google event; students who dropped out lose both. Already-delivered
 * notifications are never retracted (see reminderService.reconcileEvent).
 */
export async function onEligibilityChanged(event) {
  const [reminderResult, googleResult] = await Promise.allSettled([
    reminderService.reconcileEvent(event),
    googleSync.reconcileEventSync(event)
  ]);
  const reminders = reminderResult.status === 'fulfilled' ? reminderResult.value : { error: reminderResult.reason?.message || 'Reminder reconciliation failed' };
  const google = googleResult.status === 'fulfilled' ? googleResult.value : { error: googleResult.reason?.message || 'Google Calendar reconciliation failed' };
  if (google.error || google.failed) console.error(`[google-sync] event ${event._id}:`, google.error || `${google.failed} of ${google.attempted} student syncs failed`);
  return { reminders, google };
}

/** Event cancelled: pull back unsent reminders, remove the synced Google event for everyone who had it. */
export async function onEventCancelled(event) {
  const [reminders, google] = await Promise.all([
    reminderService.cancelEvent(event),
    googleSync.cancelEventSync(event)
  ]);
  return { reminders, google };
}

/** Bulk variant of onEligibilityChanged for every upcoming event of a company — e.g. after a PDF shortlist import. */
export async function onCompanyEligibilityChanged(companyId) {
  const PlacementEvent = (await import('../models/PlacementEvent.js')).default;
  const events = await PlacementEvent.find({
    companyId,
    startDateTime: { $gte: new Date() },
    status: { $ne: 'CANCELLED' }
  });
  const results = await Promise.all(events.map(onEligibilityChanged));
  return results.reduce(
    (acc, r) => ({
      reminders: {
        inserted: acc.reminders.inserted + r.reminders.inserted,
        cancelled: acc.reminders.cancelled + r.reminders.cancelled
      },
      google: {
        synced: acc.google.synced + r.google.synced,
        removed: acc.google.removed + r.google.removed
      }
    }),
    { reminders: { inserted: 0, cancelled: 0 }, google: { synced: 0, removed: 0 } }
  );
}
