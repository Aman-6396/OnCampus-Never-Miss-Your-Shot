import { useEffect, useState } from 'react';
import {
  enableBrowserPush, disableBrowserPush, getPushSubscriptionState, fetchVapidPublicKey
} from '../services/pushNotificationApi.js';
import './NotificationPermission.css';

/**
 * "Enable Notifications" prompt for browser push. Independent of Google
 * Calendar and of in-app notifications — a student can enable this without
 * either of the others, per the brief's independence requirement.
 */
export function NotificationPermission() {
  const [state, setState] = useState('checking'); // checking | default | granted | subscribed | denied | unsupported
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    // Offer push only if this browser supports it AND the server has VAPID keys —
    // otherwise the button would ask for permission and then fail.
    Promise.all([getPushSubscriptionState(), fetchVapidPublicKey()])
      .then(([browserState, server]) => setState(server.configured ? browserState : 'unsupported'))
      .catch(() => setState('unsupported'));
  }, []);

  if (state === 'checking' || state === 'unsupported') return null;
  if (state === 'subscribed') {
    return (
      <div className="oc-push oc-push--on">
        <span className="oc-push__icon" aria-hidden="true">🔔</span>
        <div>
          <p className="oc-push__title">Browser notifications are on</p>
          <p className="oc-push__sub">You'll get a push alert when a reminder fires, even with this tab closed.</p>
        </div>
        <button
          type="button"
          className="oc-btn oc-btn--ghost"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await disableBrowserPush().catch(() => {});
            setState('default');
            setBusy(false);
          }}
        >
          Turn off
        </button>
      </div>
    );
  }
  if (state === 'denied') {
    return (
      <div className="oc-push oc-push--off">
        <span className="oc-push__icon" aria-hidden="true">🔕</span>
        <div>
          <p className="oc-push__title">Notifications are blocked</p>
          <p className="oc-push__sub">Enable them from your browser's site settings to get push reminders here.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="oc-push oc-push--off">
      <span className="oc-push__icon" aria-hidden="true">🔔</span>
      <div>
        <p className="oc-push__title">Enable browser notifications</p>
        <p className="oc-push__sub">Get a reminder even when OnCampus isn't open in a tab.</p>
        {error && <p className="oc-push__error">{error}</p>}
      </div>
      <button
        type="button"
        className="oc-btn oc-btn--secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true); setError('');
          try {
            await enableBrowserPush();
            setState('subscribed');
          } catch (e) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Enabling' : 'Enable Notifications'}
      </button>
    </div>
  );
}
