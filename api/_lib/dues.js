/**
 * What a member still has to pay after their roll number or year was corrected.
 *
 * The plan follows the year a student was in when they applied. Someone who paid as a 4th year and
 * turns out to be a 2nd year owes the difference between the two plans. It is kept on the membership:
 *   due: { amount, paid, price, planId, planName, year, since }
 * While it is there, the student portal and everything a membership gives stay locked (dueOf in memberAuth.js).
 * They pay it online as a `topup` record, or the admin marks it as paid or lets them off.
 */
import { httpError, makeId } from './http.js';
import { getPublished } from './content.js';
import {
  accountYear, dueOf, emailsOn, getStudentByEmail, requireMember, updateStudentProfile, updateStudentRollNo, updateStudentYear,
} from './memberAuth.js';
import { dateText, getMember, isLive, loadMembers, otherWithRoll, rememberAs, saveMembership } from './memberships.js';
import { findCapturedPayment, paymentMode } from './razorpay.js';
import { KINDS, markPaid } from './records.js';
import { hfind, hgetall } from './store.js';
import { membershipDetails, rollOf } from '../../src/utils/duplicates.js';
import { membershipEnds } from '../../src/utils/plans.js';
import { planMatchesYear } from '../../src/utils/pricing.js';
import { STUDY_YEARS, currentStudyYear, rollMismatch, rollYear, yearByRoll, yearName, yearWhenApplied } from '../../src/utils/studyYear.js';

const priceOf = (plan) => Math.max(0, Number(plan?.price) || 0);
const plansNow = async () => (await getPublished()).content.membershipPlans || [];

/** Works out what is still to pay for the year the membership has now. Never gives money back. */
export function setDue(rec, plans) {
  const { due: old } = rec;
  delete rec.due;
  const year = yearName(yearWhenApplied(rec));
  const right = plans.filter((p) => planMatchesYear(p, year)).sort((a, b) => priceOf(a) - priceOf(b))[0];
  const own = plans.find((p) => p.id === rec.planId);
  const paid = Math.max(Number(rec.amount) || 0, priceOf(own));
  // Nothing is known about what they paid for, or it is the right plan already
  if (!right || !paid || planMatchesYear(own, year) || rec.dueWaived === right.id) return;
  const amount = priceOf(right) - paid;
  if (amount <= 0) return;
  const since = old?.planId === right.id ? old.since : new Date().toISOString();
  rec.due = { amount, paid, price: priceOf(right), planId: right.id, planName: right.name, year, since };
}

export const dueNote = (rec) =>
  rec.due ? `They paid for a cheaper plan, so they have to pay ₹${rec.due.amount} more. Their student portal is locked until then.` : '';

/** The membership with something still to pay, of the student who signed in with this email, or null. */
export async function owedBy(email) {
  const [apps, active] = await Promise.all([hgetall(KINDS.membership), hgetall(KINDS.activeMember)]);
  return [...apps, ...active].find((m) => dueOf(m) && emailsOn(m).includes(email)) || null;
}

/** Signed in, and nothing left to pay. For everything the student portal can do. */
export async function requireOpenPortal(req) {
  const session = requireMember(req);
  const owed = await owedBy(session.email);
  if (owed) throw httpError(403, `Please pay the remaining ₹${owed.due.amount} for your membership first. Your student portal opens after that.`);
  return session;
}

/* ------------------------------------------------------------------ The student corrects themselves */

/**
 * Gets their own membership ready for the roll number of their account, and refuses the number of someone
 * else. Returns the step that saves it, so that nothing is saved anywhere when it is refused.
 */
async function ownCorrection(email, rollNo, oldRollNo, { isNeeded = () => true } = {}) {
  const { members } = await loadMembers();
  const all = members.filter((m) => emailsOn(m.rec).includes(email));
  const mine = all.some(isLive) ? all.filter(isLive) : all;
  const found = mine.find((m) => m.signs.roll === rollOf(oldRollNo)) || (mine.length === 1 ? mine[0] : null);
  if (!found) return async () => {};
  const { rec } = found;
  if (isLive(found) && otherWithRoll(members, { rollNo }, rec)) {
    throw httpError(409, 'Another member has this roll number already. Please check it. If it is yours, ask at the IETE desk.');
  }
  return async () => {
    const before = membershipDetails(rec);
    const isNewRoll = rollOf(before.rollNo) !== rollOf(rollNo);
    // An admin confirmed another year than the roll number says: that stays while the joining year is the same
    const isSure = rec.yearSure && rollYear(before.rollNo) === rollYear(rollNo);
    const year = isSure ? '' : yearByRoll(rollNo);
    const isNewYear = Boolean(year) && year !== yearName(currentStudyYear(rec));
    // The number of the membership did not fit its year, and this one does
    const isFixed = !isNewYear && Boolean(year) && rollYear(before.rollNo) !== rollYear(rollNo);
    if (!isNewRoll && !isNewYear) return;
    const now = new Date().toISOString();
    rec.customer = { ...rec.customer, rollNo, ...(isNewYear && { year }) };
    if (isNewYear) rec.yearSetAt = now;
    if (isNewRoll) {
      Object.assign(rec, { yearSure: Boolean(isSure), rollNoBefore: before.rollNo, rollNoChangedAt: now });
      rememberAs(rec, [before]); // so that an uploaded sheet with the old roll number does not add them again
    }
    setDue(rec, await plansNow());
    if (isNeeded(rec, isFixed)) await saveMembership(rec, { yearToo: isNewYear });
  };
}

/**
 * Some corrected the roll number of their account before that reached the membership. It is caught up as
 * soon as they open the website when they have to pay more with it, or when it is the one that fits their
 * year. Otherwise either number may be the wrong one, so they are only asked (`outdated`).
 * Answers whether the membership was read too early.
 */
export async function catchUp(student, memberships) {
  const now = rollYear(student?.rollNo);
  if (!student?.isCbitStudent || now < 1 || now > STUDY_YEARS.length) return false;
  const isBehind = (m) => !m.yearSure && !m.due && emailsOn(m).includes(student.email)
    && rollYear(m.customer?.rollNo) > 0 && rollYear(m.customer?.rollNo) !== now;
  if (!memberships.some(isBehind)) return false;
  let changed = false;
  const isNeeded = (rec, isFixed) => (changed = Boolean(rec.due) || isFixed);
  // Someone else may have this number: then they are asked, and told so when they press the button
  await ownCorrection(student.email, student.rollNo, student.rollNo, { isNeeded }).then((save) => save()).catch((err) => {
    if (err.status !== 409) throw err;
  });
  return changed;
}

export async function changeOwnRoll(session, rollNo) {
  const student = await getStudentByEmail(session.email);
  if (student?.isCbitStudent && rollYear(rollNo) < 1) throw httpError(400, rollMismatch({ rollNo }));
  const correct = await ownCorrection(session.email, rollNo.trim().toUpperCase(), student?.rollNo || session.rollNo);
  const updated = await updateStudentRollNo(session, rollNo);
  await correct();
  return updated;
}

export async function changeOwnYear(session, year) {
  const student = await getStudentByEmail(session.email);
  const correct = student?.isCbitStudent ? await ownCorrection(session.email, student.rollNo, student.rollNo) : null;
  const updated = await updateStudentYear(session, year);
  await correct?.();
  return updated;
}

export async function changeOwnProfile(session, fields) {
  const before = await getStudentByEmail(session.email);
  const isNewYear = Boolean(fields.year) && fields.year !== accountYear(before);
  const correct = isNewYear && before?.isCbitStudent ? await ownCorrection(session.email, before.rollNo, before.rollNo) : null;
  const saved = await updateStudentProfile(session, fields);
  await correct?.();
  return saved;
}

/** What the membership still says, when their account says something newer: { rollNo, year } or null. */
export function outdated(rec, student) {
  if (!rec || !student?.isCbitStudent || rollYear(student.rollNo) < 1) return null;
  const { rollNo = '', year } = membershipDetails(rec);
  const isSame = rollOf(rollNo) === rollOf(student.rollNo);
  if (isSame && (rec.yearSure || !yearByRoll(student.rollNo) || year === yearByRoll(student.rollNo))) return null;
  return { rollNo, year };
}

/* ------------------------------------------------------------------ Paying it */

const topupFor = (rec, more) => ({
  id: makeId('CBIT-DUE'),
  kind: 'topup',
  membershipId: rec.id,
  customer: { name: rec.customer?.sscName || rec.customer?.name || '', email: rec.customer?.email || '', phone: rec.customer?.phone || '', rollNo: rec.customer?.rollNo || '' },
  planId: rec.due.planId,
  planName: rec.due.planName,
  year: rec.due.year,
  amount: rec.due.amount,
  description: `Difference for the ${rec.due.year} plan (${rec.customer?.rollNo || rec.id})`,
  createdAt: new Date().toISOString(),
  ...more,
});

/** For the checkout. The same order is used again, so that nobody can pay the difference twice. */
export async function buildTopup(_body, _content, { session } = {}) {
  if (!session?.email) throw httpError(401, 'Please sign in first.');
  const rec = await owedBy(session.email);
  if (!rec) throw httpError(409, 'There is nothing left to pay. Please refresh this page.');
  const mode = paymentMode();
  const started = (await hfind(KINDS.topup, 'membershipId', rec.id)).filter((t) => t.status === 'pending' && t.paymentMode === mode);
  // Paid before, but this website never heard of it: the window was closed or the network was gone
  if (mode === 'live') {
    for (const old of started) {
      const payment = old.razorpayOrderId && (await findCapturedPayment(old.razorpayOrderId));
      if (payment) return markPaid(old, { paymentId: payment.id, mode: 'live' });
    }
  }
  const same = started.find((t) => t.planId === rec.due.planId && t.amount === rec.due.amount);
  if (same) return same;
  const fresh = topupFor(rec);
  fresh.customer.email = session.email;
  return fresh;
}

/** The difference was paid: the membership gets the right plan, and the portal opens. Doing it twice changes nothing. */
export async function settleTopup(topup) {
  const rec = await getMember(topup.membershipId);
  if (!rec || rec.topups?.some((t) => t.id === topup.id)) return;
  const plans = await plansNow();
  const usual = () => membershipEnds(rec.acceptedAt, rec, plans);
  // A date the admin typed stays
  const isUsual = rec.acceptedAt && rec.expiresAt && dateText(rec.expiresAt) === dateText(usual());
  Object.assign(rec, {
    planId: topup.planId,
    planName: topup.planName,
    amount: (Number(rec.amount) || 0) + topup.amount,
    topups: [...(rec.topups || []), { id: topup.id, amount: topup.amount, paymentId: topup.paymentId, paidAt: topup.paidAt }],
  });
  if (isUsual) rec.expiresAt = usual();
  setDue(rec, await plansNow());
  await saveMembership(rec);
}

/** The admin: { id, how }. 'paid' at the desk, or 'waive' when they need not pay it. */
export async function settleByAdmin({ id, how }) {
  const rec = await getMember(String(id || ''));
  if (!rec?.due) throw httpError(409, 'There is nothing left to pay here. Refresh this page.');
  if (how === 'paid') {
    await markPaid(topupFor(rec), { paymentId: 'OFFLINE', mode: 'offline' });
    return { record: await getMember(rec.id) };
  }
  if (how !== 'waive') throw httpError(400, 'Choose what to do with the extra payment.');
  rec.dueWaived = rec.due.planId;
  delete rec.due;
  return { record: await saveMembership(rec) };
}
