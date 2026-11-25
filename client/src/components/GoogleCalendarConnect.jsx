import { useState } from 'react';
import { startGoogleConnect } from '../services/googleCalendarApi.js';
import './GoogleCalendarConnect.css';

const BENEFITS = [
  'Application deadlines', 'Online assessments', 'Exams', 'Drives',
  'Technical interviews', 'HR interviews', 'Results', 'Selection updates'
];
const DISMISS_KEY = 'oncampus.googleConnect.dismissedUntil';

/** Shown the first time a student opens the calendar without Google connected. */
export function GoogleCalendarConnect({ onDismiss, configured = null }) {
  const [dismissed, setDismissed] = useState(
    () => Number(localStorage.getItem(DISMISS_KEY) || 0) > Date.now()
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const connect = async () => {
    if (configured === false) return;
    setBusy(true); setError('');
    try {
      await startGoogleConnect(); // full-page redirect to Google; only returns on failure
    } catch (e) {
      setError(e.code === 'GOOGLE_NOT_CONFIGURED'
        ? 'Google Calendar is not set up on this server yet. Ask the placement cell to finish the Google configuration.'
        : 'Google Calendar could not be connected. Please try again.');
      setBusy(false);
    }
  };

  if (dismissed) return null;

  const notNow = () => {
    // Reappears after a week rather than being gone forever from one click.
    localStorage.setItem(DISMISS_KEY, String(Date.now() + 7 * 24 * 60 * 60 * 1000));
    setDismissed(true);
    onDismiss?.();
  };

  return (
    <div className="oc-gcal-connect">
      <div className="oc-gcal-connect__icon" aria-hidden="true">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
          <rect x="3" y="4" width="18" height="17" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M3 9h18M8 2.5v3M16 2.5v3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </div>
      <div className="oc-gcal-connect__body">
        <h3>Connect Google Calendar</h3>
        <p>Placement dates sync to Google Calendar automatically after you connect. Open Google Calendar on your phone and allow its notifications to receive reminders.</p>
        <ul className="oc-gcal-connect__list">
          {BENEFITS.map((b) => (
            <li key={b}><span aria-hidden="true">✓</span>{b}</li>
          ))}
        </ul>
        {configured === false ? (
          <div className="oc-gcal-connect__error" role="status">
            <strong>Google Calendar connection is not configured yet.</strong>
            <span>The project owner must add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to oncampus/server/.env and enable Google Calendar in Google Cloud. Your OnCampus calendar still works; syncing to personal Google accounts will be available after server setup.</span>
          </div>
        ) : error && <p className="oc-gcal-connect__error" role="alert">{error}</p>}
        <div className="oc-gcal-connect__actions">
          <button type="button" className="oc-btn oc-btn--primary" onClick={connect} disabled={busy || configured === false}>
            {configured === false ? 'Google setup required' : busy ? 'Opening Google' : 'Connect Google Calendar'}
          </button>
          <button type="button" className="oc-btn oc-btn--ghost" onClick={notNow}>
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
