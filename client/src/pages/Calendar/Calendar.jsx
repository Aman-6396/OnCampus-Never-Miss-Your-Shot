import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MonthGrid } from '../../components/MonthGrid.jsx';
import { EventModal } from '../../components/EventModal.jsx';
import { CalendarHeader } from '../../components/CalendarHeader.jsx';
import { UpcomingEvents } from '../../components/UpcomingEvents.jsx';
import { GoogleCalendarConnect } from '../../components/GoogleCalendarConnect.jsx';
import { GoogleCalendarStatus } from '../../components/GoogleCalendarStatus.jsx';
import { NotificationPermission } from '../../components/NotificationPermission.jsx';
import { LoadingState } from '../../components/LoadingState.jsx';
import { ErrorState } from '../../components/ErrorState.jsx';
import { fetchEvents } from '../../services/calendarApi.js';
import { fetchGoogleStatus } from '../../services/googleCalendarApi.js';
import { EVENT_LABEL } from '../../utils/format.js';
import './Calendar.css';

const TYPES = Object.keys(EVENT_LABEL);

const monthBounds = (cursor) => {
  // Pad by a week each side so events in the leading/trailing grid cells appear.
  const from = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  from.setDate(from.getDate() - 7);
  const to = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  to.setDate(to.getDate() + 7);
  to.setHours(23, 59, 59, 999);
  return { from: from.toISOString(), to: to.toISOString() };
};

export default function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const [cursor, setCursor] = useState(() => new Date());
  const [events, setEvents] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [activeTypes, setActiveTypes] = useState([]);
  const [openId, setOpenId] = useState(() => params.get('event'));
  const [google, setGoogle] = useState({ configured: null, connected: false, email: null });
  const [banner, setBanner] = useState(null);

  const load = useCallback(() => {
    setStatus('loading');
    fetchEvents(monthBounds(cursor))
      .then((data) => { setEvents(data); setStatus('ready'); })
      .catch((e) => { setError(e.message); setStatus('error'); });
  }, [cursor]);

  useEffect(load, [load]);

  const loadGoogleStatus = useCallback(() => {
    fetchGoogleStatus().then(setGoogle).catch(() => {});
  }, []);
  useEffect(loadGoogleStatus, [loadGoogleStatus]);

  // Surface the outcome of the Google OAuth redirect, then clean the URL.
  useEffect(() => {
    const flag = params.get('google');
    if (!flag) return;
    setBanner(
      flag === 'connected'
        ? { tone: 'ok', text: 'Google Calendar connected. Your eligible events will sync automatically from now on.' }
        : { tone: 'error', text: 'Google Calendar could not be connected. Please try again.' }
    );
    if (flag === 'connected') loadGoogleStatus();
    params.delete('google');
    setParams(params, { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(
    () => (activeTypes.length ? events.filter((e) => activeTypes.includes(e.eventType)) : events),
    [events, activeTypes]
  );

  const upNext = useMemo(
    () => visible
      .filter((e) => new Date(e.startDateTime) >= new Date() && e.status !== 'CANCELLED')
      .slice(0, 4),
    [visible]
  );

  const typesPresent = useMemo(() => TYPES.filter((t) => events.some((e) => e.eventType === t)), [events]);

  const shift = (delta) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1));
  const toggleType = (t) =>
    setActiveTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  return (
    <div className="oc-page oc-calendar">
      <div className="oc-page__head">
        <h1>Your placement calendar</h1>
      </div>

      <div className="oc-integrations">
        <NotificationPermission />
        {google.connected
          ? <GoogleCalendarStatus email={google.email} onDisconnected={loadGoogleStatus} />
          : <GoogleCalendarConnect configured={google.configured} />}
      </div>

      {banner && (
        <p className={`oc-banner oc-banner--${banner.tone}`} role="status">
          {banner.text}
          <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss">Dismiss</button>
        </p>
      )}

      <CalendarHeader
        cursor={cursor}
        onShift={shift}
        onToday={() => setCursor(new Date())}
        typesPresent={typesPresent}
        activeTypes={activeTypes}
        onToggleType={toggleType}
      />

      <div className="oc-calendar__layout">
        <div>
          {status === 'loading' && <LoadingState rows={4} />}
          {status === 'error' && <ErrorState title="The calendar could not load" message={error} onRetry={load} />}
          {status === 'ready' && (
            <MonthGrid cursor={cursor} events={visible} onSelectEvent={(e) => setOpenId(e.id)} />
          )}

          <p className="oc-legend">
            <span className="oc-legend__key oc-legend__key--critical" /> Deadlines, assessments, interviews and offers
            <span className="oc-legend__key oc-legend__key--info" /> Drives, talks and results
            <span className="oc-legend__key oc-legend__key--phase-upcoming" /> Upcoming drives
            <span className="oc-legend__key oc-legend__key--phase-ongoing" /> Drive deadline within 7 days
            <span className="oc-legend__key oc-legend__key--phase-closed" /> Finished drives
          </p>
        </div>

        <UpcomingEvents events={upNext} onSelect={setOpenId} ready={status === 'ready'} />
      </div>

      {openId && (
        <EventModal
          eventId={openId}
          googleConnected={google.connected}
          onClose={() => {
            setOpenId(null);
            if (params.get('event')) {
              params.delete('event');
              setParams(params, { replace: true });
            }
          }}
        />
      )}
    </div>
  );
}
