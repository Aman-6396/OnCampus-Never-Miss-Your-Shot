import User from '../models/User.js';
import { saveSubscription, removeSubscription, isPushConfigured } from '../services/pushNotificationService.js';
import { asyncHandler, ok } from '../utils/ApiError.js';

/** POST /api/notifications/push/subscribe */
export const subscribe = asyncHandler(async (req, res) => {
  const { subscription } = req.body;
  const saved = await saveSubscription(req.user._id, subscription, req.headers['user-agent']);
  ok(res, { subscribed: true, id: saved._id });
});

/** DELETE /api/notifications/push/subscribe */
export const unsubscribe = asyncHandler(async (req, res) => {
  await removeSubscription(req.user._id, req.body?.endpoint);
  ok(res, { subscribed: false });
});

/** GET /api/notifications/preferences */
export const getPreferences = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('notificationPreferences').lean();
  ok(res, {
    push: user?.notificationPreferences?.push ?? true,
    email: user?.notificationPreferences?.email ?? false,
    pushConfigured: isPushConfigured()
  });
});

/** PATCH /api/notifications/preferences */
export const updatePreferences = asyncHandler(async (req, res) => {
  const update = {};
  if (typeof req.body.push === 'boolean') update['notificationPreferences.push'] = req.body.push;
  if (typeof req.body.email === 'boolean') update['notificationPreferences.email'] = req.body.email;

  const user = await User.findByIdAndUpdate(req.user._id, { $set: update }, { new: true })
    .select('notificationPreferences')
    .lean();
  ok(res, user.notificationPreferences);
});

/** GET /api/notifications/push/vapid-public-key — lets the client subscribe without hardcoding the key. */
export const vapidPublicKey = asyncHandler(async (_req, res) => {
  ok(res, { publicKey: process.env.VAPID_PUBLIC_KEY || null, configured: isPushConfigured() });
});
