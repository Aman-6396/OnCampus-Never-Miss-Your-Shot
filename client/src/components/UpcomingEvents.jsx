import { CalendarEvent } from './CalendarEvent.jsx';
import { formatDate, relativeTime } from '../utils/format.js';

/** The "Up Next" side panel from the structural reference — a flat list of what's coming soonest. */
export function UpcomingEvents({ events, onSelect, ready }) {
  return (
    <aside className="oc-upnext">
      <h3>Up next</h3>
      {ready && events.length === 0 && (
        <p className="oc-upnext__empty">
          Nothing scheduled this month. Apply to an open drive and its rounds will appear here.
        </p>
      )}
      <div className="oc-upnext__list">
        {events.map((e) => (
          <div key={e.id} className="oc-upnext__item">
            <p className="oc-upnext__when">{formatDate(e.startDateTime)} · {relativeTime(e.startDateTime)}</p>
            <CalendarEvent event={e} onSelect={() => onSelect(e.id)} />
          </div>
        ))}
      </div>
    </aside>
  );
}
