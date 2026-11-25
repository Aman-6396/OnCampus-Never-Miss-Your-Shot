import jwt from 'jsonwebtoken';
import PlacementEvent from '../models/PlacementEvent.js';
import Company from '../models/Company.js';
import User from '../models/User.js';
import { isEligible } from '../services/eligibilityService.js';
import * as gcal from '../services/googleCalendarService.js';
import { syncStudentUpcomingEvents } from '../services/googleCalendarSyncService.js';
import { ApiError, asyncHandler, ok } from '../utils/ApiError.js';
import { publicAppUrl } from '../config/publicUrl.js';

export const status = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('google').lean();
  ok(res, {
    configured: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    connected: !!user?.google?.connectedAt,
    email: user?.google?.email || null,
    connectedAt: user?.google?.connectedAt || null
  });
});

export const authUrl = asyncHandler(async (req, res) => {
  const state = jwt.sign({ sub: req.user._id.toString(), purpose: 'google_oauth' },
    process.env.JWT_SECRET, { expiresIn: '10m' });
  ok(res, { url: gcal.buildAuthUrl(state) });
});

/** Browser redirect target — returns a redirect, not JSON. */
export const callback = asyncHandler(async (req, res) => {
  const client = publicAppUrl();
  const { code, state, error } = req.query;

  if (error || !code || !state) {
    return res.redirect(`${client}/portal/calendar?google=failed`);
  }
  let payload;
  try {
    payload = jwt.verify(state, process.env.JWT_SECRET);
    if (payload.purpose !== 'google_oauth') throw new Error('bad state');
  } catch {
    return res.redirect(`${client}/portal/calendar?google=failed`);
  }

  try {
    await gcal.exchangeCodeAndStore(code, payload.sub);
    // Backfill immediately: every event the student is already eligible for
    // should appear in Google Calendar without waiting for the next admin
    // action to trigger a sync. This is the "connect once, it just works" flow.
    syncStudentUpcomingEvents(payload.sub).catch((e) =>
      console.error('[google] initial backfill sync failed', e.message)
    );
    res.redirect(`${client}/portal/calendar?google=connected`);
  } catch (e) {
    console.error('[google] callback failed', e.message);
    res.redirect(`${client}/portal/calendar?google=failed`);
  }
});

/** POST /api/google/events/:eventId — eligibility is re-checked before pushing. */
export const pushEvent = asyncHandler(async (req, res) => {
  const event = await PlacementEvent.findById(req.params.eventId);
  if (!event) throw ApiError.notFound('That event no longer exists');
  if (!(await isEligible(event, req.user._id))) throw ApiError.notFound('That event no longer exists');
  if (!event.googleCalendarEnabled) {
    throw ApiError.badRequest('This event cannot be synced to Google Calendar');
  }

  const company = await Company.findById(event.companyId).select('name').lean();
  const result = await gcal.pushEvent(req.user._id, event, company);
  ok(res, result);
});

/**
 * POST /api/google/sync — manual "Sync Now". A recovery/refresh action per
 * the brief, not the primary sync path (that's automatic — see
 * audienceSyncService.js and the callback's initial backfill above).
 */
export const syncAll = asyncHandler(async (req, res) => {
  const { attempted, synced, results } = await syncStudentUpcomingEvents(req.user._id);
  ok(res, results, { attempted, synced });
});

export const disconnect = asyncHandler(async (req, res) => {
  await gcal.disconnect(req.user._id);
  ok(res, { connected: false });
});
