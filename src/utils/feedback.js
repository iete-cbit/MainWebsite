/** Feedback after an event: what is asked, when it is open, and the totals. Used by the website, admin panel and server. */
import { normalizeCustomFields, validateAndCleanCustomAnswers } from './dhyuthi.js';
import { formatEventDate } from './eventDetails.js';
import { eventTimes } from './eventSchedule.js';

/** What 1 to 5 stars mean. */
export const RATING_WORDS = { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Very good', 5: 'Excellent' };
export const STARS = [1, 2, 3, 4, 5];
export const RATING_TYPE = ['rating', 'Stars (1 to 5)'];

/** Feedback that opens by itself also closes by itself, this many days after the event. */
export const OPEN_DAYS = 30;

/** Asked after every event, below the stars for the whole event. The admin can change these. */
export const DEFAULT_QUESTIONS = [
  { id: 'useful', label: 'How useful was it for you?', type: 'rating', required: true },
  { id: 'organised', label: 'How well was it organised?', type: 'rating', required: true },
  { id: 'people', label: 'How were the speakers, judges or coordinators?', type: 'rating', required: false },
  { id: 'again', label: 'Would you come to our next event?', type: 'select', required: true, options: ['Yes', 'Maybe', 'No'] },
  { id: 'liked', label: 'What did you like the most?', type: 'textarea', required: false },
  { id: 'better', label: 'What should we do better next time?', type: 'textarea', required: false },
];

export const normalizeQuestions = (list) => normalizeCustomFields(list, [RATING_TYPE[0]]);

/** Stars are checked like a dropdown with the choices 1 to 5. → { answers, error } */
export function checkAnswers(questions, given) {
  const list = normalizeQuestions(questions);
  const { answers, error } = validateAndCleanCustomAnswers(
    { customFields: list.map((q) => (q.type === 'rating' ? { ...q, type: 'select', options: STARS.map(String) } : q)) },
    given
  );
  const typeOf = new Map(list.map((q) => [q.id, q.type]));
  return { answers: answers.map((a) => ({ ...a, type: typeOf.get(a.id) })), error };
}

/**
 * Every event that can have feedback: { id, ids, name, date, times }. A fest event and the event on
 * the Events page that is linked to it are one and the same: people register under the fest event.
 */
export function feedbackEvents(content) {
  const own = content.eventDivisions.flatMap((d) => d.events).filter((e) => e?.id && !e.sample);
  const fest = (content.dhyuthiEvents || []).filter((e) => e?.id);
  const festIds = new Set(fest.map((e) => e.id));
  const entry = (event, twins = []) => {
    const dated = [...twins, event].find((e) => eventTimes(e)) || event;
    return {
      id: event.id,
      ids: [event, ...twins].map((e) => e.id),
      name: event.title || event.name || 'Event',
      date: formatEventDate(dated),
      times: eventTimes(dated),
    };
  };
  return [
    ...fest.map((e) => entry(e, own.filter((o) => o.festLinkedId === e.id))),
    ...own.filter((e) => !festIds.has(e.festLinkedId)).map((e) => entry(e)),
  ];
}

/** 'before' | 'open' | 'closed'. mode: '' opens by itself after the event, 'open' and 'closed' are set by the admin. */
export function feedbackState({ times }, mode, now = Date.now()) {
  if (mode === 'open' || mode === 'closed') return mode;
  if (!times || now < times.endsAt) return 'before';
  return now < times.endsAt + OPEN_DAYS * 86400000 ? 'open' : 'closed';
}

export const feedbackAddress = (eventId) => `/feedback/${encodeURIComponent(eventId)}`;

const averageOf = (numbers) => (numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null);
export const averageRating = (feedback) => averageOf(feedback.map((f) => f.rating));

/**
 * The answers to each question put together, in the order of the form. Questions that were taken off
 * the form later come last. → [{ id, label, type, count, average?, bars?: [{ label, count }], texts?: [{ value, name }] }]
 */
export function tally(feedback, questions) {
  const asked = new Map(questions.map((q) => [q.id, { ...q, given: [] }]));
  feedback.forEach((f) =>
    f.answers.forEach((a) => {
      if (!asked.has(a.id)) asked.set(a.id, { id: a.id, label: a.label, type: a.type, options: [], given: [] });
      asked.get(a.id).given.push({ value: a.value, name: f.name });
    })
  );
  return [...asked.values()].map(({ id, label, type, options = [], given }) => {
    const out = { id, label, type, count: given.length };
    const bar = (value, name = value) => ({ label: name, count: given.filter((g) => String(g.value) === String(value)).length });
    if (type === 'rating') {
      return { ...out, average: averageOf(given.map((g) => Number(g.value))), bars: [...STARS].reverse().map((n) => bar(n, `${n} ${n === 1 ? 'star' : 'stars'}`)) };
    }
    if (type === 'select' || type === 'checkbox') {
      const choices = type === 'checkbox' ? ['Yes', 'No'] : options;
      return { ...out, bars: [...new Set([...choices, ...given.map((g) => g.value)])].map((value) => bar(value)) };
    }
    return { ...out, texts: given };
  });
}
