/**
 * The rules by which interview times follow the interviews. Nothing is read or saved here: it gets the
 * interviews as they are at this moment and says which of them need another time (see followTimes in
 * interviewRoom.js).
 *
 * Everyone who still has to be interviewed stands in one line, in the order of their times:
 *  - today's times follow each other from the moment the panel is really free, and only once it is there
 *  - whoever does not fit today any more is the first one on the next interview day
 *  - when time is left today, the first ones of the next days come today
 *  - another day only changes when somebody leaves it or comes to it
 */
import { dayNumber, minutesOf, momentOn } from '../../src/utils/interviewPlan.js';

const MINUTE = 60 * 1000;
/** Nobody has to come earlier than this many minutes from now, unless they are in the waiting room already. */
export const NOTICE = 30;
/** The panel waits this long for someone whose turn it is. Then they go to the end of the line. */
export const PATIENCE = 15;
/** After missing their turn this often they count as "Did not join". */
export const CHANCES = 3;
// The last interview of a day may be over this much later than planned
const GRACE = 15;
// An interview that is still running after its time is expected to take at least this much longer
const STILL = 5;
// Times that passed longer ago are left to the admin
const OLD_DAYS = 3;

const STEP = 5 * MINUTE; // times look like 5:35 PM, not 5:33 PM
const nearest = (ms) => Math.round(ms / STEP) * STEP;
const upTo = (ms) => Math.ceil(ms / STEP) * STEP;
const slotOf = (row) => new Date(row.slotAt).getTime();

/** The times that are taken. `pause` is the time between two interviews. */
function agenda(pause) {
  const taken = [];
  return {
    take: (from, length) => taken.push({ from, to: from + length }),
    /** The first moment from `from` on when `length` fits between the others. */
    firstFree(from, length) {
      let at = from;
      for (let i = 0; i <= taken.length; i += 1) {
        const now = at;
        const other = taken.find((t) => now < t.to + pause && now + length + pause > t.from);
        if (!other) return at;
        at = other.to + pause;
      }
      return at;
    },
  };
}

/**
 * line       everyone with a time who still has to be interviewed, without the one in the room
 * active     { startedAt, minutes, hasLeft }: the interview in the room now, or null
 * freeSince  since when a moderator is in the room without a candidate (ms), or 0 when none is there
 * isHere     (row) => whether they are in the waiting room
 * held       an interview was held today
 * canTell    (row) => whether they hear about another time by email
 * windowOf   (row) => { from, to }, the time of the day kept for their first preference, or nothing
 * day        { minutes, gap, dayStart, dayEnd, offDays }, the usual interview day
 * → { moves: Map(row => its new time in ms), missed: the row whose turn passed without them, or null }
 */
export function followInterviews({ line, active = null, freeSince = 0, isHere = () => false, held = false, canTell = () => true, windowOf = () => null, day, now = Date.now() }) {
  const today = dayNumber(now);
  const pause = day.gap * MINUTE;
  const lengthOf = (row) => (row.minutes || day.minutes) * MINUTE;
  const own = (row) => {
    const w = windowOf(row);
    return w && minutesOf(w.to) - minutesOf(w.from) >= lengthOf(row) / MINUTE ? w : null;
  };

  /** The admin said "not earlier than this" for the day they are on: that moment, or 0. */
  const chosenFor = (row) => (row.earliest && dayNumber(row.earliest) === dayNumber(row.slotAt) ? Math.min(slotOf(row), new Date(row.earliest).getTime()) : 0);

  const sorted = line.filter((r) => dayNumber(r.slotAt) >= today - OLD_DAYS).sort((a, b) => slotOf(a) - slotOf(b));
  const old = sorted.filter((r) => dayNumber(r.slotAt) < today);
  const ofToday = sorted.filter((r) => dayNumber(r.slotAt) === today);
  const later = sorted.filter((r) => dayNumber(r.slotAt) > today);
  const inRoom = active && dayNumber(active.startedAt) === today ? active : null;
  const hasBegun = Boolean(inRoom) || held || ofToday.some((r) => slotOf(r) <= now);

  const times = new Map(); // row → its time from now on
  const front = []; // go to another day, before the others there
  const back = []; // the same, but after them
  let missed = null;
  const pulled = new Set();

  if (hasBegun) {
    // Until a moderator is there nobody knows when it goes on: times stay, but whoever cannot come today any more goes
    const isPanelThere = Boolean(inRoom || freeSince);
    const plan = agenda(pause);
    const start = momentOn(today, day.dayStart);
    const end = momentOn(today, day.dayEnd);
    const limit = Math.max(end + GRACE * MINUTE, ...ofToday.map((r) => slotOf(r) + lengthOf(r)));
    const soon = upTo(now + NOTICE * MINUTE);
    let free = now;
    if (inRoom) {
      const over = new Date(inRoom.startedAt).getTime() + inRoom.minutes * MINUTE + pause;
      free = inRoom.hasLeft ? Math.min(Math.max(over, now), now + pause) : Math.max(over, now + STILL * MINUTE);
    }
    free = nearest(free);

    let due = [...old, ...ofToday];
    const turn = !inRoom && ofToday[0] && slotOf(ofToday[0]) <= now ? ofToday[0] : null;
    if (turn) {
      due = due.filter((r) => r !== turn);
      const waited = freeSince && !isHere(turn) ? now - Math.max(slotOf(turn), freeSince) : -1;
      if (waited >= PATIENCE * MINUTE) {
        missed = turn;
        if ((turn.missed || 0) + 1 < CHANCES) (due.length ? due : back).push(turn);
      } else if (!(freeSince && isHere(turn)) && free + lengthOf(turn) > Math.max(limit, slotOf(turn) + lengthOf(turn) + GRACE * MINUTE)) front.push(turn);
      else {
        // They can go in at any moment, so their time stays, however late it is while both sides are there.
        // The others wait for them only while they are expected.
        plan.take(waited >= 0 ? slotOf(turn) : free, lengthOf(turn));
        times.set(turn, slotOf(turn));
      }
    }

    for (const row of due) {
      const length = lengthOf(row);
      const slot = slotOf(row);
      const w = own(row);
      const isTodays = row !== missed && dayNumber(slot) === today;
      // Nobody comes before the day starts, except when that was their time already
      let from = Math.max(soon, start);
      if (isTodays) {
        from = canTell(row) ? Math.min(slot, from) : slot;
        from = Math.max(from, chosenFor(row));
      }
      if (w) from = Math.max(from, momentOn(today, w.from));
      if (isHere(row)) from = free;
      const at = plan.firstFree(Math.max(from, free), length);
      if (at + length > limit) (row === missed ? back : front).push(row);
      else {
        plan.take(at, length);
        times.set(row, isPanelThere ? at : slot);
      }
    }

    // Time is left: the first ones of the next days come today. Not before today's interviews can have started.
    if (isPanelThere && !front.length && now >= start - NOTICE * MINUTE) {
      for (const row of later) {
        if (!canTell(row) || chosenFor(row) || row.missed) continue;
        const w = own(row);
        const at = plan.firstFree(Math.max(free, soon, start, w ? momentOn(today, w.from) : 0), lengthOf(row));
        if (at + lengthOf(row) > Math.min(end, w ? momentOn(today, w.to) : end)) continue;
        plan.take(at, lengthOf(row));
        times.set(row, at);
        pulled.add(row);
      }
    }
  } else front.push(...old);

  /* ---------------- The other days */
  const ahead = hasBegun ? later : [...ofToday, ...later];
  const days = [...new Set(ahead.map((r) => dayNumber(r.slotAt)))];
  let [first, last] = [front, back];
  let next = today + (hasBegun || momentOn(today, day.dayStart) < now + NOTICE * MINUTE ? 1 : 0);
  for (let i = 0; i < days.length || first.length || last.length; i += 1) {
    const number = i < days.length ? days[i] : next;
    next = Math.max(next, number + 1);
    if (i > 400) break; // an interview that is longer than the day fits nowhere
    if (i >= days.length && day.offDays.includes(new Date(number * 24 * 60 * MINUTE).getUTCDay())) continue;
    const here = ahead.filter((r) => dayNumber(r.slotAt) === number);
    const stay = here.filter((r) => !pulled.has(r));
    if (!first.length && !last.length && stay.length === here.length) continue;

    const plan = agenda(pause);
    // A time chosen by hand for one person does not say when the day starts
    const starts = here.filter((r) => !chosenFor(r)).map(slotOf);
    const soon = upTo(now + NOTICE * MINUTE);
    const from = Math.max(soon, starts.length ? Math.min(...starts) : momentOn(number, day.dayStart));
    const end = Math.max(momentOn(number, day.dayEnd), ...here.map((r) => slotOf(r) + lengthOf(r)));
    const people = [...first, ...stay, ...last];
    const isSame = !first.length && stay.length === here.length;
    if (isSame) stay.forEach((r) => { plan.take(slotOf(r), lengthOf(r)); times.set(r, slotOf(r)); });
    // A time of the day of their own is given away first, the shortest one before the others
    const room = (row) => { const w = own(row); return w ? minutesOf(w.to) - minutesOf(w.from) : 24 * 60; };
    for (const row of [...people].sort((a, b) => room(a) - room(b))) {
      if (isSame && stay.includes(row)) continue;
      const w = own(row);
      const chosen = stay.includes(row) ? chosenFor(row) : 0;
      const at = plan.firstFree(Math.max(chosen ? soon : from, w ? momentOn(number, w.from) : 0, chosen), lengthOf(row));
      if (at + lengthOf(row) > Math.min(end, w ? momentOn(number, w.to) : end)) continue;
      plan.take(at, lengthOf(row));
      times.set(row, at);
    }
    const rest = people.filter((r) => !times.has(r));
    first = rest.filter((r) => !last.includes(r));
    last = rest.filter((r) => last.includes(r));
  }

  const moves = new Map([...times].filter(([row, at]) => at !== slotOf(row)));
  return { moves, missed };
}
