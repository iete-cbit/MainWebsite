/**
 * Works out when an event happens and whether it is Upcoming, Ongoing or Completed,
 * from its saved dates and times. Everything is in India time, wherever the visitor is.
 * Days are plain 'YYYY-MM-DD' strings.
 */

export const EVENT_STATUSES = ['Upcoming', 'Ongoing', 'Completed'];

const DAY_MS = 86400000;
const IST_OFFSET_MS = 5.5 * 3600000;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const toUTC = (iso) => Date.parse(`${iso}T00:00:00Z`);
const fromUTC = (ms) => new Date(ms).toISOString().slice(0, 10);

function isDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const ms = toUTC(value);
  return !Number.isNaN(ms) && fromUTC(ms) === value;
}

const isTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''));

export const todayIST = (now = Date.now()) => fromUTC(now + IST_OFFSET_MS);
export const addDays = (iso, days) => fromUTC(toUTC(iso) + days * DAY_MS);
export const daysBetween = (from, to) => Math.round((toUTC(to) - toUTC(from)) / DAY_MS);
/** 0 = Sunday … 6 = Saturday */
export const weekdayOf = (iso) => new Date(toUTC(iso)).getUTCDay();

/** 'YYYY-MM' moved by a number of months. */
export function addMonths(month, count) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + count, 1)).toISOString().slice(0, 7);
}

/** Formats a day, e.g. formatDay('2026-12-23', { day: 'numeric', month: 'short' }). */
export function formatDay(iso, options) {
  return new Date(toUTC(iso)).toLocaleDateString('en-IN', { ...options, timeZone: 'UTC' });
}

/** Reads dates typed as text on older events: "24 Feb 2027" or "18–19 Jan 2027". */
function rangeFromText(text) {
  const m = /^\s*(\d{1,2})(?:\s*[–-]\s*(\d{1,2}))?\s+([A-Za-z]{3,9})\s+(\d{4})/.exec(String(text || ''));
  if (!m) return null;
  const month = MONTHS.indexOf(m[3].slice(0, 3).toLowerCase()) + 1;
  const day = (d) => `${m[4]}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const start = day(m[1]);
  const end = m[2] ? day(m[2]) : start;
  return isDay(start) && isDay(end) && end >= start ? { start, end } : null;
}

/** First and last day of an event, or null when it has no date yet. */
export function eventRange(evt) {
  if (!evt) return null;
  if (!isDay(evt.startDate)) return rangeFromText(evt.eventDateText || evt.date);

  const start = evt.startDate;
  if (isDay(evt.endDate)) return { start, end: evt.endDate > start ? evt.endDate : start };

  // No end date: use a duration such as "2 Days"…
  const days = Number(/^\s*(\d{1,2})\s*-?\s*days?\b/i.exec(evt.duration || '')?.[1] || 1);
  if (days > 1) return { start, end: addDays(start, days - 1) };
  // …or run past midnight when it ends earlier than it starts (e.g. 6 PM to 10 AM).
  const overnight = isTime(evt.startTime) && isTime(evt.endTime) && evt.endTime <= evt.startTime;
  return { start, end: overnight ? addDays(start, 1) : start };
}

/** { startsAt, endsAt } in milliseconds, or null when the event has no date yet. */
export function eventTimes(evt) {
  const range = eventRange(evt);
  if (!range) return null;
  const startsAt = Date.parse(`${range.start}T${isTime(evt.startTime) ? evt.startTime : '00:00'}:00+05:30`);
  const dayEnds = Date.parse(`${range.end}T23:59:59+05:30`);
  let endsAt = isTime(evt.endTime) ? Date.parse(`${range.end}T${evt.endTime}:00+05:30`) : dayEnds;
  if (endsAt <= startsAt) endsAt = dayEnds;
  return { startsAt, endsAt };
}

/** 'Upcoming' | 'Ongoing' | 'Completed'. Events with no date keep the status saved on them. */
export function getEventStatus(evt, now = Date.now()) {
  const times = eventTimes(evt);
  if (!times) return EVENT_STATUSES.includes(evt?.status) ? evt.status : 'Upcoming';
  if (now < times.startsAt) return 'Upcoming';
  return now < times.endsAt ? 'Ongoing' : 'Completed';
}

/** The one line shown on the calendar. */
export const calendarLine = (evt) => String(evt?.calendarNote || evt?.summary || '').trim();

/** Weeks (Sunday first) covering a 'YYYY-MM' month, each an array of 7 days. */
export function monthWeeks(month) {
  const first = `${month}-01`;
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const weeks = [];
  for (let sunday = addDays(first, -weekdayOf(first)); sunday <= last; sunday = addDays(sunday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(sunday, i)));
  }
  return weeks;
}

/**
 * Places dated events on one week: which columns each covers, and which line it sits on
 * so that events sharing a day never overlap. `events` need a `range`.
 */
export function layoutWeek(week, events) {
  const [sunday, saturday] = [week[0], week[6]];
  const laneEnds = []; // last column used on each line
  const segments = events
    .filter((e) => e.range.start <= saturday && e.range.end >= sunday)
    .sort((a, b) => a.range.start.localeCompare(b.range.start) || b.range.end.localeCompare(a.range.end))
    .map((event) => {
      const from = Math.max(0, daysBetween(sunday, event.range.start));
      const to = Math.min(6, daysBetween(sunday, event.range.end));
      let lane = laneEnds.findIndex((end) => end < from);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = to;
      return {
        event,
        lane,
        column: from + 1,
        span: to - from + 1,
        startsBefore: event.range.start < sunday,
        endsAfter: event.range.end > saturday,
      };
    });
  return { segments, lanes: laneEnds.length };
}
