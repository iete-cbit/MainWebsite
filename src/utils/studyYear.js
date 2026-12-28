/**
 * Year of study: used by the forms, the admin panel and the server, so they always agree.
 *
 * A CBIT roll number says when its owner joined: 1601 YY BBB RRR. YY is the year of joining (24 is the
 * college year 2024–25), BBB the branch, and RRR the number in the branch, starting from 001.
 * The membership form and the student portal refuse a year that does not match it, because the year
 * decides the price. Someone may really be in another year, such as after repeating one: an admin can
 * set that (`yearSure`), so the admin's screens only point it out.
 */

export const STUDY_YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];

export const yearName = (n) => (n > 0 ? `${n}${['st', 'nd', 'rd'][n - 1] || 'th'} Year` : '');

/** "2nd Year", "2", "II", "II year" → 2 */
export function yearIn(text) {
  const found = /\b(?:([1-6])\s*(?:st|nd|rd|th)?|(IV|I{1,3}))\s*(?:year|yr)?\b/i.exec(String(text || ''));
  return Number(found?.[1]) || ['', 'I', 'II', 'III', 'IV'].indexOf(found?.[2]?.toUpperCase() || '');
}

/** The college year (as the calendar year it starts in) a moment belongs to. It starts on 1 July, India time. */
function collegeYear(date = Date.now()) {
  const ist = new Date(new Date(date).getTime() + 5.5 * 60 * 60 * 1000);
  return ist.getUTCFullYear() - (ist.getUTCMonth() < 6 ? 1 : 0);
}

const lettersAndDigits = (rollNo) => String(rollNo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** The calendar year in which the owner of a CBIT roll number joined, or 0 when it is not a complete one. */
function joinedIn(rollNo) {
  const found = /^1601(\d\d)\d{3}(?!000)\d{3}$/.exec(lettersAndDigits(rollNo));
  return found ? 2000 + Number(found[1]) : 0;
}

/** Which year the owner of a CBIT roll number is in at a moment: 5 or more once they have finished, 0 when it cannot say. */
export function rollYear(rollNo, at) {
  const joined = joinedIn(rollNo);
  return joined ? Math.max(0, collegeYear(at) - joined + 1) : 0;
}

/** The same as a name to fill in, "3rd Year", or ''. */
export const yearByRoll = (rollNo, at) => STUDY_YEARS[rollYear(rollNo, at) - 1] || '';

/** The year someone is in at a moment, when it is known which year they were in at an earlier one. */
export function yearNow(year, since, now = Date.now()) {
  const then = yearIn(year);
  if (!then || !since || Number.isNaN(new Date(since).getTime())) return then;
  return then + Math.max(0, collegeYear(now) - collegeYear(since));
}

/**
 * Which year a member is in now, or 0 when unknown. The membership says which year they were in when
 * they applied (or when an admin last corrected it), so every college year since then adds one.
 * It never comes from the student's own profile, which they can change at any time.
 */
export function currentStudyYear(membership, now = Date.now()) {
  const plan = /\b([1-6])(?:st|nd|rd|th) year/i.exec(membership?.planName || '');
  const then = yearIn(membership?.customer?.year) || Number(plan?.[1]) || 0;
  if (!then) return rollYear(membership?.customer?.rollNo, now);
  return yearNow(yearName(then), membership.yearSetAt || membership.appliedAt || membership.paidAt || membership.createdAt, now);
}

/** Which year a member was in when they applied. It decides the plan. */
export function yearWhenApplied(membership, now = Date.now()) {
  const applied = membership?.appliedAt || membership?.paidAt || membership?.createdAt || now;
  return currentStudyYear(membership, now) - (collegeYear(now) - collegeYear(applied));
}

/**
 * For the admin's lists: what the roll number says about the year, when the membership says something
 * else and no admin has confirmed it (`yearSure`). Otherwise ''.
 */
export function yearDoubt(membership, now = Date.now()) {
  const finished = STUDY_YEARS.length + 1;
  const says = Math.min(finished, rollYear(membership?.customer?.rollNo, now));
  if (!says || membership.yearSure || says === Math.min(finished, currentStudyYear(membership, now))) return '';
  return says === finished ? 'Roll number says they have finished' : `Roll number says ${yearName(says)}`;
}

/**
 * What to tell someone about a roll number and a year of study, or null when there is nothing to say.
 * `use` is the year to offer instead. Written for the student themselves, or with about 'them' for an admin.
 */
export function rollYearNote({ rollNo, year, at, isCbit = false, about = 'you' }) {
  const roll = lettersAndDigits(rollNo);
  const own = about === 'you';
  const whose = own ? 'Your' : 'This';
  const joined = joinedIn(roll);
  if (!joined) {
    if (roll.length < 4 || (!isCbit && !roll.startsWith('1601'))) return null;
    if (!roll.startsWith('1601')) return { text: 'CBIT roll numbers start with 1601. Please check the roll number.' };
    // Say nothing while it is still being typed
    return roll.length < 12 ? null : { text: 'A CBIT roll number has 12 digits, like 160124735042. Please check it.' };
  }
  const now = collegeYear(at) - joined + 1;
  if (now < 1) return { text: `${whose} roll number says ${own ? 'you join' : 'they join'} in ${joined}, which has not started yet. Please check it.` };
  const start = `${whose} roll number says ${own ? 'you' : 'they'} joined in ${joined}`;
  if (now > STUDY_YEARS.length) return { text: `${start}, so ${own ? 'you' : 'they'} should have finished by now. Please check it.` };
  if (!year || yearIn(year) === now) return null;
  return { text: `${start}, so ${own ? 'you are' : 'they are'} in ${yearName(now)} now, not ${yearName(yearIn(year)) || year}.`, use: yearName(now) };
}

/** Why a CBIT student cannot go on with this roll number and year, or ''. */
export function rollMismatch(study) {
  const note = rollYearNote({ ...study, isCbit: true });
  if (note?.use) return `${note.text} Please correct the one that is wrong. If both are right, ask at the IETE desk.`;
  return note?.text || (joinedIn(study.rollNo) ? '' : 'A CBIT roll number has 12 digits, like 160124735042. Please check it.');
}

/**
 * The values of a form after the roll number was typed. The year follows the roll number until someone
 * chooses another year themselves. `followed` remembers the year that was filled in.
 */
export function withRoll(form, rollNo) {
  const follows = !form.year || form.year === (form.followed ?? yearByRoll(form.rollNo));
  if (!follows) return { ...form, rollNo };
  const year = yearByRoll(rollNo) || form.year;
  return { ...form, rollNo, year, followed: year };
}
