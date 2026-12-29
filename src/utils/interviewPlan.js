/**
 * When each interview takes place. Used by the server, which decides, and by the admin screen, which
 * shows the same plan before it is saved.
 *
 * There is one panel, so interviews follow each other: the interview, then a few minutes to decide the
 * score and the position. What does not fit in a day goes on at the same start time on the next one.
 * All days and times are India time, where a day always has 24 hours.
 */
import { formatTime12h } from './eventDetails.js';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const IST = 330 * MINUTE;
const LONGEST = 366; // days to look ahead

/** '17:30' → 1050 minutes after midnight, or NaN. */
export function minutesOf(time) {
  const found = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(time || ''));
  return found ? Number(found[1]) * 60 + Number(found[2]) : NaN;
}

/** The time of day of a moment, as '17:30'. */
export const timeOfDay = (moment) => new Date(new Date(moment).getTime() + IST).toISOString().slice(11, 16);

/** Which day it is in India, as a number: the same for two moments on one day. */
export const dayNumber = (moment) => Math.floor((new Date(moment).getTime() + IST) / DAY);

/** The moment on such a day at '17:30' in India. */
export const momentOn = (day, time) => day * DAY - IST + minutesOf(time) * MINUTE;

/** Still worth telling the student about: it has a time, and that is not over yet. */
export const isAhead = (row, usualMinutes) =>
  row.status === 'scheduled' && Boolean(row.slotAt) && Date.now() < new Date(row.slotAt).getTime() + (row.minutes || usualMinutes) * MINUTE;

/** The interviews that keep the panel busy: [{ from, to }]. One that was held at another time does not. */
export const busyTimes = (rows, usualMinutes) =>
  rows
    .filter((r) => r.slotAt && r.status !== 'skipped' && r.status !== 'no_show' && !(r.status === 'done' && new Date(r.slotAt).getTime() > Date.now()))
    .map((r) => {
      const from = new Date(r.slotAt).getTime();
      return { from, to: from + (r.minutes || usualMinutes) * MINUTE };
    });

/**
 * Start times (in ms) for `count` interviews, the first one at `start`. Fewer when they do not fit.
 * until    '22:00': every interview is over by then. Without it they simply follow each other.
 * offDays  days of the week without interviews, 0 is Sunday
 * busy     interviews that already have a time: the new ones go around them
 * days     how many days to look at
 */
export function planInterviews({ count, start, minutes, gap = 0, until = '', offDays = [], busy = [], days = LONGEST }) {
  const first = new Date(start).getTime();
  const length = minutes * MINUTE;
  const pause = gap * MINUTE;
  const midnight = Math.floor((first + IST) / DAY) * DAY - IST;
  const taken = [...busy].sort((a, b) => a.from - b.from);
  const times = [];
  for (let day = 0; day < (until ? days : 1) && times.length < count; day += 1) {
    if (until && offDays.includes(new Date(midnight + day * DAY + IST).getUTCDay())) continue;
    const end = until ? midnight + day * DAY + minutesOf(until) * MINUTE : Infinity;
    let at = first + day * DAY;
    while (times.length < count && at + length <= end) {
      const other = taken.find((b) => at < b.to + pause && at + length + pause > b.from);
      if (other) at = other.to + pause;
      else {
        times.push(at);
        at += length + pause;
      }
    }
  }
  return times;
}

/**
 * The same when some people are interviewed only at a time of the day of their own, such as 19:00 to
 * 20:00, on as many days as that takes. Everyone else goes around them, so no time is left empty.
 * windows  one for each person, in their order: { from, to }, or null for any time
 * → their start times in that order, undefined for whoever does not fit
 */
export function planInWindows({ windows, start, until, busy = [], ...rest }) {
  const groups = new Map(); // people with the same window share it
  windows.forEach((w, i) => {
    const key = w ? `${w.from}-${w.to}` : '';
    groups.set(key, { window: w, places: [...(groups.get(key)?.places || []), i] });
  });
  // The shortest window first, as it has the least room to go elsewhere. Those without one come last.
  const length = ({ window: w }) => (w ? minutesOf(w.to) - minutesOf(w.from) : DAY);
  const times = [];
  const taken = [...busy];
  for (const { window: w, places } of [...groups.values()].sort((a, b) => length(a) - length(b))) {
    const own = w ? { start: momentOn(dayNumber(start), w.from), until: w.to } : { start, until };
    planInterviews({ ...rest, ...own, count: places.length, busy: taken }).forEach((at, i) => {
      times[places[i]] = at;
      taken.push({ from: at, to: at + rest.minutes * MINUTE });
    });
  }
  return windows.map((_, i) => times[i]);
}

/** What is wrong with a window of the interview day, or ''. The day: { dayStart, dayEnd, minutes } */
export function windowProblem({ from, to }, { dayStart, dayEnd, minutes }) {
  if (!(minutesOf(from) >= 0 && minutesOf(to) >= 0)) return 'Pick from when and until when.';
  if (minutesOf(from) < minutesOf(dayStart)) return `This starts before the first interview of the day (${formatTime12h(dayStart)}).`;
  if (minutesOf(to) > minutesOf(dayEnd)) return `This ends after the interviews of the day (${formatTime12h(dayEnd)}).`;
  if (minutesOf(from) + minutes > minutesOf(to)) return `Not even one interview of ${minutes} minutes fits in this time.`;
  return '';
}
