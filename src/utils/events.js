/**
 * One event, seen the same way everywhere: on the Events pages, the fest pages, entry passes, emails,
 * the admin panel and the server.
 *
 * An event on the Events page can be the same as a fest event (`festLinkedId`). Then each detail has
 * one place: the event on the Events page says when and where it is, the fest event says its name and
 * how to register (fee, team size, open or closed, links and instructions). The other one only shows it.
 */
import { formatEventDate, formatEventTime } from './eventDetails.js';
import { todayIST } from './eventSchedule.js';

const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));

/** Typed in the event on the Events page. */
export const WHEN_AND_WHERE = ['startDate', 'endDate', 'eventDateText', 'startTime', 'endTime', 'duration', 'venue', 'registrationDeadline', 'date', 'time'];
/** Typed in the fest event. */
export const HOW_TO_REGISTER = ['fee', 'standardFee', 'isfFee', 'planDiscounts', 'minTeam', 'maxTeam', 'teamSize', 'registrationOpen', 'groupLinks', 'instructions', 'defaultSlot'];

const take = (from, keys) => Object.fromEntries(keys.map((key) => [key, from[key]]));

/** "2 – 4 Members", from the smallest and the largest team. */
export function teamSizeText({ minTeam, maxTeam }) {
  const min = Math.max(1, Number(minTeam) || 1);
  const max = Math.max(min, Number(maxTeam) || min);
  if (max === 1) return 'Individual';
  return min === max ? `${max} Members` : `${min} – ${max} Members`;
}

const divisionsOf = (content) => (Array.isArray(content?.eventDivisions) ? content.eventDivisions : []);
const festOf = (content) => (Array.isArray(content?.dhyuthiEvents) ? content.dhyuthiEvents : []).filter((e) => e?.id);

/** The event on the Events page that is the same as this fest event, or undefined. */
export const twinOf = (content, festId) =>
  festId ? divisionsOf(content).flatMap((d) => d.events || []).find((e) => e.festLinkedId === festId) : undefined;

/** The fest event that is the same as this event on the Events page, or undefined. */
export const festTwinOf = (content, event) =>
  event?.festLinkedId ? festOf(content).find((e) => e.id === event.festLinkedId) : undefined;

/** The ids of an event and of its twin. */
export function idsOf(content, id) {
  const own = divisionsOf(content).flatMap((d) => d.events || []).find((e) => e.id === id || (id && e.festLinkedId === id));
  return [...new Set([id, own?.id, festTwinOf(content, own)?.id].filter(Boolean))];
}

/** The fest events, each with the date and place of its twin. */
export const festEventsNow = (content) =>
  festOf(content).map((evt) => {
    const twin = twinOf(content, evt.id);
    return twin ? { ...evt, ...take(twin, WHEN_AND_WHERE), twinId: twin.id } : evt;
  });

/** An event on the Events page, with the name, fee and registration of its twin. */
export function eventNow(content, event) {
  const fest = festTwinOf(content, event);
  if (!fest) return event.festLinkedId ? { ...event, festLinkedId: undefined } : event; // its fest event was deleted
  return {
    ...event,
    ...take(fest, HOW_TO_REGISTER),
    title: String(fest.title || fest.name || event.title || '').trim(),
    fee: '',
    standardFee: Math.max(0, Number(fest.standardFee) || 0),
    memberDefault: 'free',
    teamSize: teamSizeText(fest),
  };
}

export const divisionsNow = (content) =>
  divisionsOf(content).map((d) => ({ ...d, events: (d.events || []).map((e) => eventNow(content, e)) }));

/* ------------------------------------------------------------------ Registrations */

/** The last day to register has passed (India time). */
export const deadlinePassed = (event, now = Date.now()) =>
  isDay(event?.registrationDeadline) && todayIST(now) > event.registrationDeadline;

/** 'open', 'closed' (stopped by an admin) or 'over' (the last day to register has passed). */
export function registrationState(event, now = Date.now()) {
  if (event?.registrationOpen === false) return 'closed';
  return deadlinePassed(event, now) ? 'over' : 'open';
}
export const isRegistrationOpen = (event, now) => registrationState(event, now) === 'open';

/** What changes on an event when an admin opens or stops its registrations. Opening it again takes off a last day that has passed. */
export const withRegistration = (event, open, now) => ({
  ...event,
  registrationOpen: open,
  ...(open && deadlinePassed(event, now) && { registrationDeadline: '' }),
});

/** What to save to open or stop the registrations of an event: on the event itself and on its twin. */
export function registrationChanges(content, id, open, now) {
  const ids = idsOf(content, id);
  const change = (e) => (ids.includes(e.id) ? withRegistration(e, open, now) : e);
  const isIn = (list) => list.some((e) => ids.includes(e.id));
  return {
    ...(isIn(festOf(content)) && { dhyuthiEvents: (list) => list.map(change) }),
    ...(isIn(divisionsOf(content).flatMap((d) => d.events || [])) && {
      eventDivisions: (list) => list.map((d) => ({ ...d, events: (d.events || []).map(change) })),
    }),
  };
}

/* ------------------------------------------------------------------ One event by its id */

/** { event, isFest, divisionSlug } with everything as it is now, or null when it was deleted. */
export function findEvent(content, id, divisionSlug = '') {
  if (!id) return null;
  const fest = festEventsNow(content).find((e) => e.id === id);
  if (fest) return { event: fest, isFest: true, divisionSlug: '' };
  const divisions = divisionsOf(content);
  const own = divisions.filter((d) => d.slug === divisionSlug);
  for (const d of [...own, ...divisions]) {
    const event = (d.events || []).find((e) => e.id === id);
    if (event) return { event: eventNow(content, event), isFest: false, divisionSlug: d.slug };
  }
  return null;
}

/**
 * Name, date, time and place for a registration. They come from the event as it is now, so a pass
 * follows an event that was renamed or moved. What was saved with the registration only counts
 * when the event was deleted.
 */
export function eventFacts(record, content) {
  const event = findEvent(content, record?.eventId, record?.divisionSlug)?.event;
  if (!event) return { eventName: record?.eventName || 'Event', eventDate: record?.eventDate || '', eventTime: '', venue: record?.venue || '' };
  return {
    eventName: String(event.title || event.name || record?.eventName || 'Event').trim(),
    eventDate: formatEventDate(event),
    eventTime: formatEventTime(event) || String(event.time || '').trim(),
    venue: String(event.venue || '').trim(),
  };
}

