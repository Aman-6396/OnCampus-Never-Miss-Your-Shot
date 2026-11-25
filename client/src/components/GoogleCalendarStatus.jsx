import { useState } from 'react';
import { syncAllToGoogle, disconnectGoogle } from '../services/googleCalendarApi.js';
import './GoogleCalendarStatus.css';

/** Shown once a student has connected Google Calendar. */
export function GoogleCalendarStatus({ email, onDisconnected }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);

  const syncNow = async () => {
    setBusy(true); setNote(null);
    try {
      const res = await syncAllToGoogle();
      const failedResults = res.filter((r) => r.error);
      const failed = failedResults.length;
      const firstError = failedResults[0]?.error;
      const reconnectNeeded = /invalid_grant|invalid credentials|token has been expired or revoked/i.test(firstError || '');
      setNote({
        tone: failed ? 'error' : 'ok',
        text: failed
          ? `${res.length - failed} synced, ${failed} could not be synced. ${reconnectNeeded ? 'Reconnect Google Calendar. ' : ''}First error: ${firstError || 'Unknown Google Calendar error'}`
          : `${res.length} event${res.length === 1 ? '' : 's'} synced.`
      });
    } catch (e) {
      setNote({ tone: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await disconnectGoogle();
      onDisconnected?.();
    } finally {
      setBusy(false);
      setConfirmingDisconnect(false);
    }
  };

  return (
    <div className="oc-gcal-status">
      <div className="oc-gcal-status__row">
        <span className="oc-gcal-status__check" aria-hidden="true">✓</span>
        <div>
          <p className="oc-gcal-status__title">Google Calendar connected</p>
          <p className="oc-gcal-status__email">{email}</p>
        </div>
        <div className="oc-gcal-status__actions">
          <a className="oc-btn oc-btn--ghost" href="https://calendar.google.com" target="_blank" rel="noreferrer">
            Open Google Calendar
          </a>
          <button type="button" className="oc-btn oc-btn--ghost" disabled={busy} onClick={syncNow}>
            {busy ? 'Syncing' : 'Sync Now'}
          </button>
          {!confirmingDisconnect ? (
            <button type="button" className="oc-btn oc-btn--ghost" onClick={() => setConfirmingDisconnect(true)}>
              Disconnect
            </button>
          ) : (
            <span className="oc-gcal-status__confirm">
              Stops future syncing. Events already on Google stay put.
              <button type="button" className="oc-btn oc-btn--primary" disabled={busy} onClick={disconnect}>
                Confirm disconnect
              </button>
              <button type="button" className="oc-btn oc-btn--ghost" onClick={() => setConfirmingDisconnect(false)}>
                Cancel
              </button>
            </span>
          )}
        </div>
      </div>
      <p className="oc-gcal-status__note">
        New eligible placement dates sync automatically. To get phone alerts, install Google Calendar on your phone and allow its notifications.
      </p>
      {note && <p className={`oc-gcal-status__banner oc-gcal-status__banner--${note.tone}`}>{note.text}</p>}
    </div>
  );
}
