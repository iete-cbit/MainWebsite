/**
 * Sorting and filtering any list by its details. Nothing here changes or saves anything: a list is only
 * shown in another order, or with fewer lines.
 *
 * A detail is described once, and used for both:
 *   id, label
 *   of       (row) => its value. Several values, such as the colors of a product, all count.
 *   kind     'text' (is sorted; the search box finds it) | 'choice' | 'date' | 'number'
 *   choices  [[value, words]] of a choice, in their own order. Without them its values are the words, A to Z.
 *   none     words for the rows without a value
 *   ways     words for the two directions, when the usual ones do not fit
 *   up       starts with the lowest number, or with the earliest date for what is still to come
 */
const detail = (kind) => (id, label, of, more = {}) => ({ id, label, of, kind, ...more });
export const text = detail('text');
export const choice = detail('choice');
export const date = detail('date');
export const number = detail('number');
export const yesNo = (id, label, of, [yes, no] = ['Yes', 'No']) => choice(id, label, (r) => (of(r) ? 'yes' : 'no'), { choices: [['yes', yes], ['no', no]] });
export const rollNumber = (of, id = 'rollNo') => text(id, 'Roll number', of, { ways: ['Lowest first', 'Highest first'] });

/** The filter for the rows without a value. */
export const NONE = '(none)';

const tidy = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');
/** 'ECE', 'ece' and ' ECE ' are one choice. */
export const keyOf = (value) => tidy(value).toLowerCase();
const valuesOf = (field, row) => [field.of(row)].flat().filter((v) => tidy(v) !== '');

const IST = 5.5 * 60 * 60 * 1000;
const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const timeOf = (value) => (typeof value === 'number' ? value : Date.parse(value));
/** The day in India, "2026-12-29". */
const dayOf = (value) => (isDay(value) ? value : new Date(timeOf(value) + IST).toISOString().slice(0, 10));

/** What a row is sorted by, or null when it has nothing there. */
function rankOf(field, row) {
  const values = valuesOf(field, row);
  if (!values.length) return null;
  if (field.kind === 'text') return tidy(values.join(' '));
  if (field.kind === 'choice') {
    if (!field.choices) return tidy(values[0]);
    const at = field.choices.findIndex(([value]) => keyOf(value) === keyOf(values[0]));
    return at < 0 ? field.choices.length : at;
  }
  const n = field.kind === 'date' ? timeOf(values[0]) : Number(values[0]);
  return Number.isFinite(n) ? n : null;
}

const { compare } = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const startsHigh = (field) => (field.kind === 'number' || field.kind === 'date') && !field.up;

/** Rows without a value come last in both directions, and equal ones keep the order they had. */
export function sortRows(rows, field, turned) {
  const way = startsHigh(field) === Boolean(turned) ? 1 : -1;
  return rows
    .map((row) => ({ row, rank: rankOf(field, row) }))
    .sort((a, b) => {
      if (a.rank === null || b.rank === null) return (a.rank === null) - (b.rank === null);
      return way * (typeof a.rank === 'string' ? compare(a.rank, b.rank) : a.rank - b.rank);
    })
    .map(({ row }) => row);
}

/**
 * The choices that are there: [{ value, words, count }]. The chosen one stays, also when nobody has it.
 * every: also the known choices that nobody has, such as an event without registrations.
 */
export function optionsOf(field, rows, chosen = '', every = false) {
  const found = new Map(); // key → how often each spelling of it is there
  let without = 0;
  for (const row of rows) {
    const values = new Map(valuesOf(field, row).map((v) => [keyOf(v), tidy(v)]));
    if (!values.size) without += 1;
    for (const [key, words] of values) {
      const spelled = found.get(key) || new Map();
      found.set(key, spelled.set(words, (spelled.get(words) || 0) + 1));
    }
  }
  const known = (field.choices || []).map(([value]) => keyOf(value));
  for (const key of [...(every ? known : []), chosen]) {
    if (key && key !== NONE && !found.has(key)) found.set(key, new Map([[key, 0]]));
  }
  const at = (o) => (known.includes(o.value) ? known.indexOf(o.value) : known.length);
  // Without words of its own, a choice is written the way most of them are
  const usual = (spelled) => [...spelled].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
  const list = [...found]
    .map(([value, spelled]) => ({
      value,
      words: field.choices?.[known.indexOf(value)]?.[1] || usual(spelled),
      count: [...spelled.values()].reduce((n, x) => n + x, 0),
    }))
    .sort((a, b) => at(a) - at(b) || compare(a.words, b.words));
  return without || chosen === NONE ? [...list, { value: NONE, words: field.none || 'Not given', count: without }] : list;
}

export const isSet = (value) => Boolean(value && (typeof value === 'string' || value.from || value.to));

function passes(field, value, row) {
  if (!isSet(value)) return true;
  const values = valuesOf(field, row);
  if (field.kind === 'choice') return value === NONE ? !values.length : values.some((v) => keyOf(v) === value);
  const { from, to } = value;
  return values.some((v) => {
    const own = field.kind === 'date' ? Number.isFinite(timeOf(v)) && dayOf(v) : Number(v);
    const limit = field.kind === 'date' ? String : Number;
    return own !== false && (!from || own >= limit(from)) && (!to || own <= limit(to));
  });
}

/** The words the search looks through, for a list that has none of its own. */
export const wordsOf = (fields, row) =>
  fields.flatMap((f) => (f.kind === 'text' || f.kind === 'choice'
    ? valuesOf(f, row).map((v) => f.choices?.find(([value]) => keyOf(value) === keyOf(v))?.[1] || tidy(v))
    : [])).join(' ').toLowerCase();

/** Whether a row stays. except: the filter that does not count, to know what its other choices would show. */
export const isShown = (row, { fields, filters = {}, search = '', searchOf }, except = '') =>
  (!search.trim() || (searchOf ? searchOf(row).toLowerCase() : wordsOf(fields, row)).includes(search.trim().toLowerCase()))
  && fields.every((f) => f.id === except || passes(f, filters[f.id], row));

/** Sorting or filtering by a detail that is the same for everyone changes nothing, so it is not offered. */
export function differs(field, rows) {
  const seen = new Set();
  for (const row of rows) {
    seen.add(valuesOf(field, row).map(keyOf).sort().join('|'));
    if (seen.size > 1) return true;
  }
  return false;
}

/** The two directions of a detail in words: ['A to Z', 'Z to A']. */
export function waysOf(field, rows) {
  if (field.ways) return field.ways;
  if (field.kind === 'number') return field.up ? ['Lowest first', 'Highest first'] : ['Highest first', 'Lowest first'];
  if (field.kind === 'date') return field.up ? ['Earliest first', 'Latest first'] : ['Newest first', 'Oldest first'];
  const own = field.choices ? optionsOf(field, rows).filter((o) => o.value !== NONE) : [];
  return own.length > 1 ? [`${own[0].words} first`, `${own.at(-1).words} first`] : ['A to Z', 'Z to A'];
}

const dayText = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

/** One filter in words: 'ECE', '3 Dec 2026 to 5 Dec 2026' or 'from 500'. */
export function filterWords(field, value, rows) {
  if (typeof value === 'string') return optionsOf(field, rows, value).find((o) => o.value === value)?.words || value;
  const [from, to] = [value.from, value.to].map((v) => v && (field.kind === 'date' ? dayText(v) : v));
  if (from && to) return from === to ? from : `${from} to ${to}`;
  return from ? `from ${from}` : `up to ${to}`;
}
