import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import {
  EVENT_STATUSES,
  addMonths,
  calendarLine,
  eventRange,
  formatDay,
  getEventStatus,
  layoutWeek,
  monthWeeks,
  todayIST,
  weekdayOf,
} from '../utils/eventSchedule';
import { formatEventDate } from '../utils/eventDetails';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function EventStatus({ status, className = '' }) {
  return (
    <span className={`cal-status is-${status.toLowerCase()} ${className}`}>
      {status === 'Completed' && <Check aria-hidden="true" />}
      {status === 'Ongoing' && <span className="cal-live" aria-hidden="true" />}
      {status === 'Upcoming' && <CalendarClock aria-hidden="true" />}
      {status}
    </span>
  );
}

/** "22–23 Dec", "30 Dec – 2 Jan" or "24 Dec". */
function shortRange({ start, end }) {
  const dayMonth = { day: 'numeric', month: 'short' };
  if (start === end) return formatDay(start, dayMonth);
  if (start.slice(0, 7) === end.slice(0, 7)) {
    return `${formatDay(start, { day: 'numeric' })}–${formatDay(end, dayMonth)}`;
  }
  return `${formatDay(start, dayMonth)} – ${formatDay(end, dayMonth)}`;
}

/**
 * Month calendar of events. Each event is coloured by its status, which comes from its dates.
 *
 *  events    list from useAllEvents()
 *  now       current time from useNow()
 *  onSelect  called with the event that was clicked
 *  onAddDay  (admin) called with the empty day that was clicked
 *  showDay   (optional) a day to bring into view, e.g. after saving an event
 */
export default function EventCalendar({
  events,
  now,
  onSelect,
  onAddDay,
  showDay,
  divisions = [],
  initialDivision = 'all',
  onDivisionChange,
}) {
  const today = todayIST(now);
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [filter, setFilter] = useState('All');
  const [division, setDivision] = useState(initialDivision || 'all');

  useEffect(() => {
    setDivision(initialDivision || 'all');
  }, [initialDivision]);

  useEffect(() => {
    if (showDay) setMonth(showDay.slice(0, 7));
  }, [showDay]);

  const selectDivision = (slug) => {
    setDivision(slug);
    onDivisionChange?.(slug);
  };

  const divisionList = useMemo(() => {
    if (Array.isArray(divisions) && divisions.length > 0) {
      return divisions.map((d) => ({ slug: d.slug, label: d.shortName || d.name }));
    }
    const map = new Map();
    events.forEach((e) => {
      if (e.divisionSlug && !map.has(e.divisionSlug)) {
        map.set(e.divisionSlug, e.divisionName || e.divisionSlug);
      }
    });
    return Array.from(map.entries()).map(([slug, label]) => ({ slug, label }));
  }, [divisions, events]);

  const withStatus = useMemo(
    () => events.map((e) => ({ ...e, range: eventRange(e), status: getEventStatus(e, now) })),
    [events, now]
  );
  const matching = withStatus.filter(
    (e) =>
      (filter === 'All' || e.status === filter) &&
      (division === 'all' || e.divisionSlug === division)
  );
  const dated = matching.filter((e) => e.range).sort((a, b) => a.range.start.localeCompare(b.range.start));
  const undated = matching.filter((e) => !e.range);

  const weeks = useMemo(() => monthWeeks(month), [month]);
  const inMonth = dated.filter((e) => e.range.start.slice(0, 7) <= month && e.range.end.slice(0, 7) >= month);
  // From an empty month, offer the nearest month that has something: later first, then earlier.
  const nearest =
    inMonth.length === 0
      ? dated.find((e) => e.range.start.slice(0, 7) > month) || dated[dated.length - 1]
      : null;

  const activeDivLabel =
    division !== 'all' ? divisionList.find((d) => d.slug === division)?.label || division : '';
  const what = [
    filter === 'All' ? '' : filter.toLowerCase(),
    activeDivLabel ? activeDivLabel.toLowerCase() : '',
  ]
    .filter(Boolean)
    .join(' ');
  const labelWord = what ? `${what} ` : '';
  const summary = inMonth.length
    ? `${inMonth.length} ${labelWord}event${inMonth.length === 1 ? '' : 's'} this month`
    : `No ${labelWord}events this month`;

  return (
    <div className="cal">
      <div className="cal-bar">
        <div className="cal-heading">
          <h3 className="cal-month" aria-live="polite">
            {formatDay(`${month}-01`, { month: 'long' })} <span>{month.slice(0, 4)}</span>
          </h3>
          <p className="cal-summary">
            {summary}
            {nearest && (
              <button type="button" onClick={() => setMonth(nearest.range.start.slice(0, 7))}>
                Go to {formatDay(nearest.range.start, { month: 'long', year: 'numeric' })}
              </button>
            )}
          </p>
        </div>

        <div className="cal-filter-row">
          <div className="cal-filters" role="group" aria-label="Filter by status">
            {['All', ...EVENT_STATUSES].map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={filter === name}
                onClick={() => setFilter(name)}
                className={`cal-filter is-${name.toLowerCase()}`}
              >
                {name !== 'All' && <span className="cal-dot" aria-hidden="true" />}
                {name}
              </button>
            ))}
          </div>

          {divisionList.length > 0 && (
            <div className="cal-div-filters" role="group" aria-label="Filter by division">
              <button
                type="button"
                aria-pressed={division === 'all'}
                onClick={() => selectDivision('all')}
                className="cal-div-filter"
              >
                All Divisions
              </button>
              {divisionList.map((d) => (
                <button
                  key={d.slug}
                  type="button"
                  aria-pressed={division === d.slug}
                  onClick={() => selectDivision(d.slug)}
                  className="cal-div-filter"
                >
                  {d.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="cal-nav">
          <button type="button" className="cal-today" onClick={() => setMonth(today.slice(0, 7))}>
            Today
          </button>
          <button type="button" className="cal-arrow" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" className="cal-arrow" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="cal-weekdays" aria-hidden="true">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d.slice(0, 3)}</span>
        ))}
      </div>

      <div className="cal-weeks" key={month}>
        {weeks.map((week) => {
          const { segments, lanes } = layoutWeek(week, dated);
          return (
            <div
              key={week[0]}
              className="cal-week"
              style={{ gridTemplateRows: `var(--cal-num-row) ${lanes ? `repeat(${lanes}, auto) ` : ''}minmax(0, 1fr)` }}
            >
              {week.map((day, i) => {
                const classes = [
                  'cal-day',
                  day.slice(0, 7) !== month && 'is-outside',
                  day === today && 'is-today',
                  (weekdayOf(day) === 0 || weekdayOf(day) === 6) && 'is-weekend',
                ]
                  .filter(Boolean)
                  .join(' ');
                const number = (
                  <time dateTime={day} className="cal-num" aria-current={day === today ? 'date' : undefined}>
                    {Number(day.slice(8))}
                  </time>
                );
                return onAddDay ? (
                  <button
                    key={day}
                    type="button"
                    className={classes}
                    style={{ gridColumn: i + 1 }}
                    onClick={() => onAddDay(day)}
                    aria-label={`Add an event on ${formatDay(day, { weekday: 'long', day: 'numeric', month: 'long' })}`}
                  >
                    {number}
                    <span className="cal-add" aria-hidden="true">
                      <Plus /> Add
                    </span>
                  </button>
                ) : (
                  <div key={day} className={classes} style={{ gridColumn: i + 1 }}>
                    {number}
                  </div>
                );
              })}

              {segments.map(({ event, lane, column, span, startsBefore, endsAfter }) => {
                const line = calendarLine(event);
                return (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() => onSelect(event)}
                    aria-label={[event.title, formatEventDate(event), event.status, line].filter(Boolean).join(', ')}
                    className={[
                      'cal-event',
                      `is-${event.status.toLowerCase()}`,
                      startsBefore && 'from-before',
                      endsAfter && 'goes-on',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    style={{ gridColumn: `${column} / span ${span}`, gridRow: lane + 2 }}
                  >
                    <EventStatus status={event.status} />
                    <span className="cal-event-title">{event.title}</span>
                    {line && <span className="cal-event-line">{line}</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>

      {/* Phones and tablets: day boxes are too narrow for descriptions, so the month is also listed in full. */}
      {inMonth.length > 0 && (
        <ul className="cal-list">
          {inMonth.map((event) => (
            <li key={event.id}>
              <button type="button" onClick={() => onSelect(event)}>
                <span className="cal-list-top">
                  <span className="cal-list-date">{shortRange(event.range)}</span>
                  <EventStatus status={event.status} />
                </span>
                <span className="cal-list-title">{event.title}</span>
                {calendarLine(event) && <span className="cal-list-line">{calendarLine(event)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {undated.length > 0 && (
        <div className="cal-undated">
          <h4>Dates to be announced</h4>
          <div>
            {undated.map((event) => (
              <button key={event.id} type="button" onClick={() => onSelect(event)}>
                {event.title}
                {formatEventDate(event) && <span>{formatEventDate(event)}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
