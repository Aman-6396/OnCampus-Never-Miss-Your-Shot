import { google } from 'googleapis';
import User from '../models/User.js';
import CalendarSync from '../models/CalendarSync.js';
import { ApiError } from '../utils/ApiError.js';
import { publicAppUrl } from '../config/publicUrl.js';

const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/userinfo.email'
];

export function oauthClient() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    throw new ApiError(503, 'GOOGLE_NOT_CONFIGURED',
      'Google Calendar is not configured on this server yet.');
  }
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${publicAppUrl()}/api/google/callback`;
  return new google.auth.OAuth2(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, redirectUri);
}

/** state carries the app JWT so the callback can attribute the token to a student. */
export function buildAuthUrl(state) {
  return oauthClient().generateAuthUrl({
    access_type: 'offline',
    prompt: 'select_account consent', // always show the account chooser, and force a refresh token on re-connect
    include_granted_scopes: true,
    scope: SCOPES,
    state
  });
}

export async function exchangeCodeAndStore(code, userId) {
  const client = oauthClient();
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);

  let email = '';
  try {
    const oauth2 = google.oauth2({ version: 'v2', auth: client });
    email = (await oauth2.userinfo.get()).data.email || '';
  } catch { /* email is cosmetic */ }

  // Google event IDs are scoped to the account/calendar that created them.
  // If the student reconnects a different Google account, old mirror IDs and
  // links would point into the previous account and Google reports them missing.
  const previousUser = await User.findById(userId).select('google.email').lean();
  const previousEmail = String(previousUser?.google?.email || '').trim().toLowerCase();
  const connectedEmail = String(email || '').trim().toLowerCase();
  if (previousEmail && connectedEmail && previousEmail !== connectedEmail) {
    await CalendarSync.deleteMany({ studentId: userId });
  }

  const update = {
    'google.email': email,
    'google.calendarId': 'primary',
    'google.connectedAt': new Date()
  };
  if (tokens.refresh_token) update['google.refreshToken'] = tokens.refresh_token;

  await User.findByIdAndUpdate(userId, { $set: update });
  return { email };
}

function googleHttpStatus(error) {
  const status = Number(error?.response?.status ?? error?.status ?? error?.code);
  return Number.isFinite(status) ? status : null;
}

function isMissingGoogleEvent(error) {
  const status = googleHttpStatus(error);
  return status === 404 || status === 410;
}

async function authedClientFor(userId) {
  const user = await User.findById(userId).select('+google.refreshToken');
  if (!user?.google?.refreshToken) {
    throw new ApiError(409, 'GOOGLE_NOT_CONNECTED', 'Connect your Google account first.');
  }
  const client = oauthClient();
  client.setCredentials({ refresh_token: user.google.refreshToken });
  return { client, calendarId: user.google.calendarId || 'primary' };
}

function toGoogleEvent(event, company) {
  const start = new Date(event.startDateTime);
  const end = event.endDateTime ? new Date(event.endDateTime) : new Date(start.getTime() + 60 * 60000);
  const label = company?.name ? `${company.name} · ${event.title}` : event.title;

  return {
    summary: `OnCampus: ${label}`,
    description: [
      event.description,
      event.round?.name ? `Round: ${event.round.name}` : '',
      'Synced from OnCampus. The OnCampus calendar remains authoritative.'
    ].filter(Boolean).join('\n\n'),
    location: event.location || undefined,
    start: { dateTime: start.toISOString(), timeZone: 'Asia/Kolkata' },
    end: { dateTime: end.toISOString(), timeZone: 'Asia/Kolkata' },
    reminders: {
      useDefault: false,
      overrides: (event.reminderSettings?.offsets || [1440, 120]).map((m) => ({
        method: 'popup',
        minutes: m
      }))
    }
  };
}

/** Insert or patch — never creates a second copy of the same event. */
export async function pushEvent(userId, event, company) {
  const { client, calendarId } = await authedClientFor(userId);
  const calendar = google.calendar({ version: 'v3', auth: client });
  const body = toGoogleEvent(event, company);

  const existing = await CalendarSync.findOne({ studentId: userId, eventId: event._id });

  let data;
  if (existing) {
    try {
      ({ data } = await calendar.events.patch({
        calendarId,
        eventId: existing.googleEventId,
        requestBody: body
      }));
    } catch (err) {
      if (!isMissingGoogleEvent(err)) throw err;
      await CalendarSync.deleteOne({ _id: existing._id }); // deleted on Google's side
      ({ data } = await calendar.events.insert({ calendarId, requestBody: body }));
    }
  } else {
    ({ data } = await calendar.events.insert({ calendarId, requestBody: body }));
  }

  await CalendarSync.findOneAndUpdate(
    { studentId: userId, eventId: event._id },
    { googleEventId: data.id, htmlLink: data.htmlLink || '', lastSyncedAt: new Date() },
    { upsert: true }
  );

  return { googleEventId: data.id, htmlLink: data.htmlLink };
}

/** Removes the synced copy of one event from one student's Google Calendar. */
export async function deleteEvent(userId, eventId) {
  const existing = await CalendarSync.findOne({ studentId: userId, eventId });
  if (!existing) return { removed: false };

  try {
    const { client, calendarId } = await authedClientFor(userId);
    const calendar = google.calendar({ version: 'v3', auth: client });
    await calendar.events.delete({ calendarId, eventId: existing.googleEventId });
  } catch (err) {
    // 404/410/"gone" all mean it's already not there on Google's side — fine.
    if (!isMissingGoogleEvent(err)) throw err;
  }

  await CalendarSync.deleteOne({ _id: existing._id });
  return { removed: true };
}

export async function disconnect(userId) {
  await User.findByIdAndUpdate(userId, {
    $unset: { 'google.refreshToken': '', 'google.email': '', 'google.connectedAt': '' }
  });
  await CalendarSync.deleteMany({ studentId: userId });
}
