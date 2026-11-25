import { EVENT_LABEL } from '../utils/format.js';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

/** Month navigation (prev/next/today) plus the event-type filter chips. */
export function CalendarHeader({ cursor, onShift, onToday, typesPresent, activeTypes, onToggleType }) {
  return (
    <div className="oc-calendar__bar">
      <div className="oc-monthnav">
        <button type="button" onClick={() => onShift(-1)} aria-label="Previous month">‹</button>
        <h2>{MONTHS[cursor.getMonth()]} {cursor.getFullYear()}</h2>
        <button type="button" onClick={() => onShift(1)} aria-label="Next month">›</button>
        <button type="button" className="oc-monthnav__today" onClick={onToday}>Today</button>
      </div>

      <div className="oc-calendar__types">
        {typesPresent.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={activeTypes.includes(t)}
            className={`oc-chip${activeTypes.includes(t) ? ' oc-chip--on' : ''}`}
            onClick={() => onToggleType(t)}
          >
            {EVENT_LABEL[t]}
          </button>
        ))}
      </div>
    </div>
  );
}
