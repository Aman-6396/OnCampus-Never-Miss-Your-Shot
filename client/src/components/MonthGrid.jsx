import { useMemo } from 'react';
import { CalendarEvent } from './CalendarEvent.jsx';
import './MonthGrid.css';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Monday-first six-week grid, so the layout never jumps between months. */
function buildMatrix(cursor) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(first);
  start.setDate(first.getDate() - offset);

  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}

export function MonthGrid({ cursor, events, onSelectEvent, maxPerDay = 3 }) {
  const days = useMemo(() => buildMatrix(cursor), [cursor]);

  const byDay = useMemo(() => {
    const map = new Map();
    for (const e of events) {
      const k = key(new Date(e.startDateTime));
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(e);
    }
    for (const list of map.values()) {
      list.sort((a, b) => new Date(a.startDateTime) - new Date(b.startDateTime));
    }
    return map;
  }, [events]);

  const todayKey = key(new Date());

  return (
    <div className="oc-month" role="grid" aria-label="Placement calendar">
      <div className="oc-month__head" role="row">
        {WEEKDAYS.map((d) => (
          <div key={d} className="oc-month__weekday" role="columnheader">
            <span className="oc-month__weekdayLong">{d}</span>
            <span className="oc-month__weekdayShort">{d[0]}</span>
          </div>
        ))}
      </div>

      <div className="oc-month__body">
        {days.map((d) => {
          const k = key(d);
          const dayEvents = byDay.get(k) || [];
          const outside = d.getMonth() !== cursor.getMonth();
          const overflow = dayEvents.length - maxPerDay;

          return (
            <div
              key={k}
              role="gridcell"
              className={[
                'oc-day',
                outside ? 'oc-day--outside' : '',
                k === todayKey ? 'oc-day--today' : '',
                dayEvents.length ? 'oc-day--busy' : ''
              ].join(' ').trim()}
            >
              <span className="oc-day__number">{d.getDate()}</span>
              <div className="oc-day__events">
                {dayEvents.slice(0, maxPerDay).map((e) => (
                  <CalendarEvent key={e.id} event={e} onSelect={onSelectEvent} compact />
                ))}
                {overflow > 0 && (
                  <button
                    type="button"
                    className="oc-day__more"
                    onClick={() => onSelectEvent(dayEvents[maxPerDay])}
                  >
                    {overflow} more
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
