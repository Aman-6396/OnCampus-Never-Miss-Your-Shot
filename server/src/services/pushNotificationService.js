import webpush from 'web-push';
import PushSubscription from '../models/PushSubscription.js';

let configured = false;

/** Called once at boot. No-op (with a console warning) if VAPID keys are absent. */
export function initPush() {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    console.warn('[push] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY not set — browser push is disabled.');
    return;
  }
  webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:placements@oncampus.edu', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  configured = true;
  console.log('[push] web-push configured');
}

export const isPushConfigured = () => configured;

export async function saveSubscription(studentId, subscription, userAgent) {
  const { endpoint, keys } = subscription;
  if (!endpoint || !keys?.p256dh || !keys?.auth) {
    throw Object.assign(new Error('Malformed push subscription'), { status: 400 });
  }
  return PushSubscription.findOneAndUpdate(
    { studentId, endpoint },
    { $set: { keys, userAgent: userAgent || '', lastSeenAt: new Date() } },
    { upsert: true, new: true }
  );
}

export async function removeSubscription(studentId, endpoint) {
  if (endpoint) return PushSubscription.deleteOne({ studentId, endpoint });
  return PushSubscription.deleteMany({ studentId }); // no endpoint given: drop all of this student's devices
}

/**
 * Sends one payload to every device a student has registered. A 404/410
 * response means the browser unsubscribed without telling us — we clean
 * that row up immediately rather than retrying it forever.
 * Returns per-subscription outcomes so the caller can record delivery status.
 */
export async function sendToStudent(studentId, payload) {
  if (!configured) return { sent: 0, failed: 0, skipped: true };

  const subs = await PushSubscription.find({ studentId }).lean();
  if (!subs.length) return { sent: 0, failed: 0, skipped: false, noSubscriptions: true };

  const body = JSON.stringify(payload);
  let sent = 0, failed = 0;

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          body
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        if (err.statusCode === 404 || err.statusCode === 410) {
          await PushSubscription.deleteOne({ _id: sub._id }).catch(() => {});
        } else {
          console.error('[push] delivery failed', err.statusCode, err.message);
        }
      }
    })
  );

  return { sent, failed, skipped: false };
}
