/**
 * How long a membership plan is valid. The admin chooses it once (`years`), and the words on the
 * website, the first perk and the date a membership ends all come from it.
 */
import { STUDY_YEARS, yearIn } from './studyYear.js';

/** Valid until the student finishes, so it depends on their year of study. */
export const UNTIL_GRADUATION = 'graduation';

const leftFrom = (year) => (yearIn(year) ? Math.max(1, STUDY_YEARS.length + 1 - yearIn(year)) : STUDY_YEARS.length);

/** For memberships whose plan was deleted, and plans saved before `years`: worked out from their name. */
export function yearsFromWords(words, year) {
  const text = String(words || '').toLowerCase();
  if (text.includes('2nd')) return 3;
  if (text.includes('3rd')) return 2;
  if (text.includes('4th')) return 1;
  return ['tenure', 'graduation', '3–4', '3-4', '4 year'].some((word) => text.includes(word)) ? leftFrom(year) : 1;
}

/** For how many years someone who is in `year` gets the plan. */
export const planYears = (plan, year) =>
  plan?.years === UNTIL_GRADUATION ? leftFrom(yearIn(year) ? year : plan.year) : Number(plan?.years) || yearsFromWords(`${plan?.id || ''} ${plan?.name || ''}`, year);

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const endsAtGraduation = (plan) => yearIn(plan.year) > 0 && planYears(plan) === leftFrom(plan.year);

/** "3 Years (Until Graduation)" */
export const planDuration = (plan) =>
  plan.years === UNTIL_GRADUATION ? 'Until Graduation' : `${count(planYears(plan), 'Year')}${endsAtGraduation(plan) ? ' (Until Graduation)' : ''}`;

/** What members get, starting with how long it is valid. */
export const planPerks = (plan) => [
  plan.years === UNTIL_GRADUATION ? 'Valid until graduation' : `Valid for ${count(planYears(plan), 'year')}${endsAtGraduation(plan) ? ' until graduation' : ''}`,
  ...(plan.perks || []),
];

/** The day a membership ends that started at `from`, as an ISO text. `plans`: the plans there are now. */
export function membershipEnds(from, rec, plans = []) {
  const plan = plans.find((p) => p.id && p.id === rec.planId);
  const end = new Date(from || Date.now());
  end.setFullYear(end.getFullYear() + (plan ? planYears(plan, rec.customer?.year) : yearsFromWords(`${rec.planId || ''} ${rec.planName || ''}`, rec.customer?.year)));
  return end.toISOString();
}

/** The plan's name as it is now. What was saved with the membership only counts when the plan was deleted. */
export const planNameOf = (rec, plans = []) => plans.find((p) => p.id && p.id === rec?.planId)?.name || rec?.planName || '';
