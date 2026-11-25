import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CompanyLogo } from './CompanyLogo.jsx';
import { StateBlock } from './StateBlock.jsx';
import { fetchEvent } from '../services/calendarApi.js';
import { addEventToGoogle, startGoogleConnect } from '../services/googleCalendarApi.js';
import { JD_ROUTE_AVAILABLE, jdRoute } from '../services/jdApi.js';
import {
  EVENT_LABEL, STATUS_LABEL, formatDateLong, formatRange, reminderLabel, orUnavailable
} from '../utils/format.js';
import './EventModal.css';

export function EventModal({ eventId, onClose, googleConnected }) {
  const navigate = useNavigate();
  const dialogRef = useRef(null);
  const [event, setEvent] = useState(null);
  const [error, setError] = useState(null);
  const [sync, setSync] = useState({ state: 'idle', message: '' });

  useEffect(() => {
    let live = true;
    setEvent(null); setError(null); setSync({ state: 'idle', message: '' });
    fetchEvent(eventId)
      .then((d) => live && setEvent(d))
      .catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [eventId]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const addToGoogle = async () => {
    if (!googleConnected) return startGoogleConnect();
    setSync({ state: 'working', message: '' });
    try {
      const { htmlLink } = await addEventToGoogle(event.id);
      setSync({ state: 'done', message: 'Added to your Google Calendar.', htmlLink });
      setEvent((e) => ({ ...e, google: { synced: true, htmlLink } }));
    } catch (e) {
      setSync({ state: 'error', message: e.message });
    }
  };

  return (
    <div className="oc-modal__backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="oc-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Event details"
        tabIndex={-1}
        ref={dialogRef}
      >
        <button type="button" className="oc-modal__close" onClick={onClose} aria-label="Close">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>

        {error && <div className="oc-modal__body"><StateBlock kind="error" title="Could not open this event" message={error} /></div>}
        {!event && !error && <div className="oc-modal__body"><StateBlock kind="loading" rows={4} /></div>}

        {event && (
          <>
            <header className={`oc-modal__head oc-modal__head--${event.severity}`}>
              <CompanyLogo src={event.company?.logo} name={event.company?.name} size={48} />
              <div>
                <p className="oc-modal__company">{event.company?.name}</p>
                <h2>{event.title}</h2>
                <div className="oc-modal__tags">
                  <span className={`oc-tag oc-tag--${event.severity}`}>{EVENT_LABEL[event.eventType]}</span>
                  {event.round?.name && <span className="oc-tag">Round {event.round.number}: {event.round.name}</span>}
                  <span className="oc-tag">{event.status === 'SCHEDULED' ? 'Scheduled' : event.status.toLowerCase()}</span>
                </div>
              </div>
            </header>

            <div className="oc-modal__body">
              <dl className="oc-facts">
                <div><dt>Date</dt><dd>{formatDateLong(event.startDateTime)}</dd></div>
                <div><dt>Time</dt><dd>{formatRange(event.startDateTime, event.endDateTime)}</dd></div>
                <div><dt>Where</dt><dd>{orUnavailable(event.location)}</dd></div>
                <div>
                  <dt>Your stage</dt>
                  <dd>{event.myApplication ? STATUS_LABEL[event.myApplication.status] : 'Not applied'}</dd>
                </div>
              </dl>

              {event.description && <p className="oc-modal__desc">{event.description}</p>}

              <section className="oc-reminders">
                <h3>Reminders</h3>
                {event.reminders.length ? (
                  <ul>
                    {event.reminders.map((r, i) => (
                      <li key={i}>
                        <span className={`oc-dot${r.delivered ? ' oc-dot--done' : ''}`} aria-hidden="true" />
                        {reminderLabel(r.offsetMinutes)}
                        <span className="oc-reminders__state">{r.delivered ? 'sent' : 'scheduled'}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="oc-reminders__none">
                    No reminders are scheduled — this event is too close, or reminders are off for it.
                  </p>
                )}
              </section>

              {sync.state === 'error' && <p className="oc-modal__alert">{sync.message}</p>}
              {sync.state === 'done' && (
                <p className="oc-modal__ok">
                  {sync.message}{' '}
                  {sync.htmlLink && <a href={sync.htmlLink} target="_blank" rel="noreferrer">Open it</a>}
                </p>
              )}
            </div>

            <footer className="oc-modal__foot">
              <button
                type="button"
                className="oc-btn oc-btn--primary"
                onClick={addToGoogle}
                disabled={sync.state === 'working' || !event.googleCalendarEnabled}
              >
                {sync.state === 'working'
                  ? 'Adding'
                  : event.google?.synced
                  ? 'Update in Google Calendar'
                  : googleConnected
                  ? 'Add to Google Calendar'
                  : 'Connect Google Calendar'}
              </button>

              <button
                type="button"
                className="oc-btn oc-btn--secondary"
                onClick={() => navigate(`/portal/companies/${event.company.slug}`)}
              >
                View company information
              </button>

              {/* Integration placeholder — enabled once the JD/Apply branch merges. */}
              <button
                type="button"
                className="oc-btn oc-btn--ghost"
                disabled={!JD_ROUTE_AVAILABLE || !event.myApplication?.jdId}
                title={JD_ROUTE_AVAILABLE ? undefined : 'Job descriptions arrive with the JD module'}
                onClick={() => navigate(jdRoute(event.myApplication.jdId))}
              >
                View JD
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
