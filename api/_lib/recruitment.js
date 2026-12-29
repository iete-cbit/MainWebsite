/**
 * The Executive Board recruitment form.
 *
 * Only a student whose membership was accepted in the admin panel, and who is in their second year
 * now, may open or send it. Paying or applying alone is not enough. Both are looked up on every
 * request, here and nowhere else, so the dashboard, the form page and a direct request all agree.
 *
 * One `recruitment` record per member per round, with the same id as their interview
 * (`<round>__<membershipId>`). Having one is what puts someone on the interview board.
 */
import { clean, httpError } from './http.js';
import { del, hfind, hget, hgetall, incrWithTtl } from './store.js';
import { touch } from './live.js';
import { KINDS, saveRecord } from './records.js';
import { computeMembershipValidity, dueOf, normalizeEmail, normalizeRollNo } from './memberAuth.js';
import { getSettings, ownsRow, roundKey, safeCustomer } from './interviews.js';
import { normalizeCustomFields, validateAndCleanCustomAnswers } from '../../src/utils/dhyuthi.js';
import { RECRUITMENT_YEAR } from '../../src/utils/recruitment.js';
import { currentStudyYear, yearName } from '../../src/utils/studyYear.js';

const isPaid = (rec) => rec?.status === 'paid' || rec?.status === 'confirmed';
const newest = (list, field) => [...list].sort((a, b) => String(b[field] || b.createdAt || '').localeCompare(String(a[field] || a.createdAt || '')))[0];

const REFUSED = {
  closed: 'Executive Board recruitment is closed now.',
  none: 'Only accepted IETE-ISF members can fill in the recruitment form. Apply for membership first.',
  pending: 'Your membership is not accepted yet. You can fill in the recruitment form once it is.',
  rejected: 'Your membership was not accepted, so you cannot fill in the recruitment form.',
  expired: 'Your membership has expired, so you cannot fill in the recruitment form.',
  dues: 'Please pay the rest of your membership fee in the Student Portal first.',
  year: 'Executive Board recruitment is only for second-year students.',
};

/** This person's membership as the admin panel decided it: { state, membership? }. */
function membershipOf(email, apps, active) {
  const mine = apps.filter((m) => isPaid(m) && ownsRow(m, email));
  // Members added straight to the active list have no application; for all others the application decides
  const known = new Set(apps.map((m) => m.id));
  const accepted = [
    ...mine.filter((m) => m.hqStatus === 'accepted'),
    ...active.filter((m) => isPaid(m) && ownsRow(m, email) && !known.has(m.applicationId || m.id)),
  ];
  const current = accepted.filter((m) => !computeMembershipValidity(m).isExpired);
  if (current.length) return { state: 'accepted', membership: newest(current, 'acceptedAt') };
  if (accepted.length) return { state: 'expired' };
  if (!mine.length) return { state: 'none' };
  return { state: newest(mine, 'paidAt').hqStatus === 'rejected' ? 'rejected' : 'pending' };
}

/**
 * Where a signed-in student stands: { state, membership?, form? }.
 * `state` is eligible | submitted | closed | none | pending | rejected | expired | dues | year.
 */
async function standing(sessionEmail, settings) {
  const email = normalizeEmail(sessionEmail);
  const round = roundKey(settings.round);
  const [apps, active, forms] = await Promise.all([
    hgetall(KINDS.membership), hgetall(KINDS.activeMember), hfind(KINDS.recruitment, 'round', round),
  ]);
  if ([...apps, ...active].some((m) => dueOf(m) && ownsRow(m, email))) return { state: 'dues' };
  const { state, membership } = membershipOf(email, apps, active);

  // Sent already: for this membership, or from another account with the same email or roll number.
  // A form whose membership is no longer accepted does not count.
  const notAccepted = new Set(apps.filter((m) => m.hqStatus !== 'accepted').map((m) => m.id));
  const id = membership && (membership.applicationId || membership.id);
  const roll = normalizeRollNo(membership?.customer?.rollNo);
  const form = forms.find((f) =>
    !notAccepted.has(f.candidateId) && (f.candidateId === id || ownsRow(f, email) || (roll && normalizeRollNo(f.customer?.rollNo) === roll)));
  if (form) return { state: 'submitted', form };

  if (state !== 'accepted') return { state };
  if (currentStudyYear(membership) !== RECRUITMENT_YEAR) return { state: 'year' };
  if (!settings.recruitment.open) return { state: 'closed' };
  return { state: 'eligible', membership };
}

/** For the student dashboard: only whether to show the form, or that it was sent. */
export async function recruitmentStatus(email) {
  const { state, form } = await standing(email, await getSettings());
  return { state, submittedAt: form?.submittedAt || '' };
}

/** For the form page. The questions are only sent to someone who may answer them. */
export async function recruitmentForm(email) {
  const settings = await getSettings();
  const { state, membership, form } = await standing(email, settings);
  if (state === 'submitted') return { state, round: settings.round, submittedAt: form.submittedAt, answers: ownsRow(form, normalizeEmail(email)) ? form.answers : [] };
  if (state !== 'eligible') return { state, round: settings.round, message: REFUSED[state] };
  const c = safeCustomer(membership.customer);
  return {
    state,
    round: settings.round,
    questions: normalizeCustomFields(settings.recruitment.questions),
    details: { name: c.name, rollNo: c.rollNo, year: yearName(RECRUITMENT_YEAR), branch: c.branch, email: c.email, phone: c.phone },
  };
}

const ALREADY_SENT = 'You have already sent the recruitment form.';

export async function submitRecruitment(email, body = {}) {
  const settings = await getSettings();
  const { state, membership } = await standing(email, settings);
  if (state === 'submitted') throw httpError(409, ALREADY_SENT);
  if (state !== 'eligible') throw httpError(403, REFUSED[state]);
  const { answers, error } = validateAndCleanCustomAnswers({ customFields: settings.recruitment.questions }, body.answers);
  if (error) throw httpError(400, error);

  const candidateId = membership.applicationId || membership.id;
  const round = roundKey(settings.round);
  const id = `${round}__${candidateId}`;
  // Two presses at the same moment: only the first one goes on
  const lock = `recruitment:${round}:${normalizeRollNo(membership.customer?.rollNo) || candidateId}`;
  if ((await incrWithTtl(lock, 60)) > 1) throw httpError(409, 'Your form is already being sent. Refresh this page in a minute.');
  try {
    if (await hget(KINDS.recruitment, id)) throw httpError(409, ALREADY_SENT);
    const now = new Date().toISOString();
    const customer = { ...safeCustomer(membership.customer), year: yearName(RECRUITMENT_YEAR) };
    const saved = await saveRecord({
      id, kind: 'recruitment', round, candidateId, status: 'submitted', customer,
      planName: clean(membership.planName, 120), answers, submittedAt: now, createdAt: now,
    });
    touch('forms');
    return { state: 'submitted', submittedAt: saved.submittedAt };
  } catch (err) {
    await del(lock).catch(() => {});
    throw err;
  }
}
