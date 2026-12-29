/**
 * Finding the same student twice: inside an uploaded sheet, in a sheet and on the website, or in two
 * records on the website. Used by the admin panel and the server, so they always agree.
 *
 * Everything here works on plain details: { name, rollNo, year, branch, section, phone, email,
 * officialEmail, fatherName, dob, address, aadharName, aadharNumber, … } (see `membershipDetails`).
 */
import { currentStudyYear, yearIn, yearName } from './studyYear.js';

const digits = (value) => String(value || '').replace(/\D/g, '');
const lower = (value) => String(value || '').trim().toLowerCase();
/** Letters and digits only, so "Flat 1, Road 2" and "flat 1 road 2" are the same. */
const plain = (value) => lower(value).normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
const phoneOf = (value) => (digits(value).length >= 10 ? digits(value).slice(-10) : '');
export const rollOf = (value) => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** The parts of someone's details that tell who they are. */
export function signsOf(d) {
  const words = lower(d.name).split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort();
  return {
    roll: rollOf(d.rollNo),
    name: words.join(' '),
    words: words.filter((w) => w.length > 2),
    emails: [d.email, d.officialEmail].map(lower).filter(Boolean),
    aadhaar: digits(d.aadharNumber).length === 12 ? digits(d.aadharNumber) : '',
    phone: phoneOf(d.phone),
    dob: String(d.dob || ''),
    also: d.alsoKnownAs || [],
  };
}

/** How a record remembers someone an admin said is the same student (`alsoKnownAs`). */
export const signatureOf = (signs) => `${signs.roll}|${signs.name}`;

/** "name, email and phone number" */
const listed = (words) => words.join(', ').replace(/, ([^,]+)$/, ' and $1');
const both = (a, b) => Boolean(a) && a === b;
const share = (a, b) => a.some((x) => b.includes(x));

/** "Asha", "Asha R" and "RAO ASHA" fit "Asha Rao". "Usha Rao" does not. */
function namesFit(x, y) {
  const [few, many] = [x.words, y.words].sort((a, b) => a.length - b.length);
  return few.length ? few.every((word) => many.includes(word)) : !x.name || !y.name || x.name === y.name;
}

/**
 * What two people have in common, from `signsOf`: null, or { kind, why }.
 *   same    surely one student: the roll number fits, and the name too
 *   likely  perhaps one student: ask, because the roll number or the name is another one
 *   clash   one roll number, but nothing else fits: two students, and somebody's number is wrong
 * One small thing in common is not enough. Friends fill in the form for each other, and twins share a
 * birthday, a surname and often a phone number.
 */
export function compareSigns(x, y) {
  if (x.also.includes(signatureOf(y)) || y.also.includes(signatureOf(x))) return { kind: 'same', why: '' };
  const strong = [share(x.emails, y.emails) && 'email', both(x.aadhaar, y.aadhaar) && 'Aadhaar number'].filter(Boolean);
  const shared = [...strong, both(x.dob, y.dob) && 'date of birth', both(x.phone, y.phone) && 'phone number'].filter(Boolean);
  const similar = share(x.words, y.words);
  if (both(x.roll, y.roll)) {
    if (namesFit(x, y) || (similar && shared.length)) return { kind: 'same', why: '' };
    if (similar) return { kind: 'likely', why: 'the same roll number, but names that only fit in part' };
    return shared.length ? { kind: 'likely', why: `the same ${listed(['roll number', ...shared])}, but different names` } : { kind: 'clash', why: '' };
  }
  const sameName = both(x.name, y.name);
  if (sameName ? !shared.length : !(similar && strong.length)) return null;
  const names = sameName ? `the same ${listed(['name', ...shared])}` : `similar names and the same ${listed(shared)}`;
  if (x.roll && y.roll) return { kind: 'likely', why: `${names}, but different roll numbers` };
  return { kind: sameName ? 'same' : 'likely', why: `${names}, but a roll number is missing` };
}

/** Only people who share one of these can be the same student. */
const keysOf = (signs) => [signs.roll, ...signs.also.map((known) => known.split('|')[0]), ...signs.emails, signs.aadhaar, signs.phone, signs.dob].filter(Boolean);

/**
 * For long lists: (signs) => the places in `list` of everyone who shares something with them, in order,
 * so nobody else has to be compared.
 */
export function nearIn(list) {
  const places = new Map();
  list.forEach((signs, i) => {
    for (const key of keysOf(signs)) {
      if (!places.has(key)) places.set(key, []);
      places.get(key).push(i);
    }
  });
  return (signs) => [...new Set(keysOf(signs).flatMap((key) => places.get(key) || []))].sort((a, b) => a - b);
}

/**
 * Puts the items of one student together, in the order they came: [{ items, likely, why }].
 * `likely` is set when it may still be two students, and `why` says what they have in common.
 * `isApart(a, b)`: an admin said that these two are different students. That counts, unless both the
 * roll number and the name are the same.
 */
export function byStudent(items, detailsOf, isApart = () => false) {
  const signs = items.map((item) => signsOf(detailsOf(item)));
  const first = items.map((_, i) => i); // the first item of the student each one belongs to
  const find = (i) => (first[i] === i ? i : (first[i] = find(first[i])));
  const reasons = new Map();
  const near = nearIn(signs);
  items.forEach((item, i) => {
    for (const j of near(signs[i])) {
      if (j >= i) break;
      const found = compareSigns(signs[i], signs[j]);
      if (!found || found.kind === 'clash') continue;
      if ((found.kind === 'likely' || !both(signs[i].roll, signs[j].roll)) && isApart(item, items[j])) continue;
      const [a, b] = [find(i), find(j)].sort((p, q) => p - q);
      first[b] = a;
      if (found.kind === 'likely') reasons.set(i, found.why);
    }
  });
  const groups = new Map();
  items.forEach((item, i) => {
    const key = find(i);
    if (!groups.has(key)) groups.set(key, { items: [], likely: false, why: '' });
    const group = groups.get(key);
    group.items.push(item);
    if (reasons.has(i)) Object.assign(group, { likely: true, why: reasons.get(i) });
  });
  return [...groups.values()];
}

/** Different students with one roll number, so somebody's is wrong: [[item, item], …]. */
export function sharedRolls(groups, detailsOf) {
  const owners = new Map();
  for (const group of groups) {
    for (const roll of new Set(group.items.map((item) => rollOf(detailsOf(item).rollNo)).filter(Boolean))) {
      const mine = group.items.find((item) => rollOf(detailsOf(item).rollNo) === roll);
      owners.set(roll, [...(owners.get(roll) || []), mine]);
    }
  }
  return [...owners.values()].filter((list) => list.length > 1);
}

/* ------------------------------------------------------------------ Side by side */

/** How a membership was paid, in a few words. */
const paymentText = ({ utr, transactionId, paymentMode, paymentId }) =>
  paymentMode === 'live' && paymentId ? `On the website, ${paymentId}` : utr ? `UTR ${utr}` : transactionId ? `Transaction ${transactionId}` : '';

/** The details of a saved membership. Photos uploaded here cannot be compared with a link to someone's Drive. */
export function membershipDetails(rec) {
  const c = rec.customer || {};
  const link = (slot) => (rec.kyc?.[slot]?.fileId ? '' : rec.kyc?.[slot]?.webViewLink || '');
  return {
    ...c,
    alsoKnownAs: rec.alsoKnownAs,
    name: c.sscName || c.name || '',
    year: yearName(currentStudyYear(rec)),
    ieteMemberId: rec.ieteMemberId || '',
    acceptedAt: rec.hqStatus === 'accepted' ? rec.acceptedAt || '' : '',
    expiresAt: rec.hqStatus === 'accepted' ? rec.expiresAt || '' : '',
    payment: paymentText(rec),
    passport: link('passport'),
    aadhaarFront: link('aadhaarFront'),
    aadhaarBack: link('aadhaarBack'),
    paymentProof: rec.paymentProof || '',
  };
}

/** The day of a moment in India, "2026-12-26". */
export const dayOf = (iso) => (Number.isNaN(new Date(iso).getTime()) ? '' : new Date(new Date(iso).getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10));
const dayText = (iso) => new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });
const masked = (number) => (digits(number).length === 12 ? `XXXX XXXX ${digits(number).slice(-4)}` : 'Not complete');

/** [detail, label, what counts as the same, how it is shown] */
const DETAILS = [
  ['name', 'Name', (v) => signsOf({ name: v }).name],
  ['rollNo', 'Roll number', rollOf],
  ['year', 'Year of study', yearIn],
  ['branch', 'Branch', plain],
  ['section', 'Section', plain],
  ['phone', 'Phone', (v) => phoneOf(v) || digits(v)],
  ['email', 'Email', lower],
  ['officialEmail', 'Official email', lower],
  ['fatherName', "Father's name", plain],
  ['dob', 'Date of birth', plain],
  ['address', 'Address', plain],
  ['aadharName', 'Name on Aadhaar', plain],
  ['aadharNumber', 'Aadhaar number', digits, masked],
  ['ieteMemberId', 'HQ member ID', plain],
  ['acceptedAt', 'Accepted on', dayOf, dayText],
  ['expiresAt', 'Valid until', dayOf, dayText],
  ['payment', 'Payment', plain],
  ['paymentProof', 'Payment proof', String],
  ['passport', 'Passport photo', String],
  ['aadhaarFront', 'Aadhaar front', String],
  ['aadhaarBack', 'Aadhaar back', String],
];

/**
 * The details that are not the same everywhere: [{ key, label, values }], one value per person.
 * An empty detail is not a difference: it can simply be filled in.
 */
export function differences(people, details = DETAILS) {
  return details.flatMap(([key, label, same, show = String]) => {
    const values = people.map((p) => p[key] || '');
    const different = new Set(values.map((v) => v && same(v)).filter(Boolean)).size > 1;
    return different ? [{ key, label, values: values.map((v) => v && show(v)) }] : [];
  });
}

/** The same for the answers to the questions of a form: lists of { label, value }. */
export function differentAnswers(lists) {
  const maps = lists.map((list) => new Map(list.map((a) => [a.label, a.value])));
  const labels = [...new Set(lists.flatMap((list) => list.map((a) => a.label)))];
  return differences(maps.map((map) => Object.fromEntries(map)), labels.map((label) => [label, label, plain]));
}

/* ------------------------------------------------------------------ Sent more than once */

const isEmpty = (value) => !value || (Array.isArray(value) && !value.length);

/** All rows one student sent, the newest first. What one of them left empty is taken from the others. */
export function newestFirst(rows) {
  const list = [...rows].sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')) || b.row - a.row);
  return list.map((row) => {
    const out = { ...row };
    for (const other of list) {
      for (const [key, value] of Object.entries(other)) if (isEmpty(out[key]) && !isEmpty(value)) out[key] = value;
    }
    return out;
  });
}
