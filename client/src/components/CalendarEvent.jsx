import { EVENT_LABEL, formatTime } from '../utils/format.js';
import { getDrivePhase } from '../utils/drivePhase.js';
import './CalendarEvent.css';

/**
 * One event chip inside a day cell.
 * Mulberry Kiss = high-stakes (deadlines, assessments, interviews, selection).
 * Blue Reverie  = informational (drives, results).
 */
export function CalendarEvent({ event, onSelect, compact = false }) {
  const cancelled = event.status === 'CANCELLED';
  const phase = event.driveId ? getDrivePhase({ status: ['COMPLETED', 'CANCELLED'].includes(event.status) ? 'Closed' : 'Active', lastDateToApply: event.startDateTime }) : null;
  const colorClass = phase ? `oc-chip-event--phase-${phase}` : `oc-chip-event--${event.severity}`;
  return (
    <button
      type="button"
      className={`oc-chip-event ${colorClass}${cancelled ? ' oc-chip-event--cancelled' : ''}`}
      onClick={() => onSelect(event)}
      title={`${event.company?.name ?? ''} — ${EVENT_LABEL[event.eventType]} at ${formatTime(event.startDateTime)}`}
    >
      <span className="oc-chip-event__time">{formatTime(event.startDateTime)}</span>
      <span className="oc-chip-event__label">
        {compact ? event.company?.name : `${event.company?.name ?? ''} · ${EVENT_LABEL[event.eventType]}`}
      </span>
    </button>
  );
}
