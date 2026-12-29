/**
 * What the admin panel does with memberships: accept and reject them, add and correct them, and put two
 * records of one student together. Uploaded sheets take the same steps (formUploads.js).
 *
 * The details of a student are kept in more than one place: their application, the active membership,
 * the recruitment form and the interview. `saveMembership` is the one way to change them, so the copies
 * never say different things.
 */
import { clean, cleanUrl, httpError, inGroups, isEmail, makeId } from './http.js';
import { sendMembershipDecisionEmail, sendRecordConfirmationEmails } from './brevo.js';
import { getPublished, getRecentContent } from './content.js';
import { deleteMember } from './deleteRecords.js';
import { dueNote, setDue } from './dues.js';
import { deleteKycFile, formatAadhar, maskAadhar, photoFrom, uploadKycFile } from './gdrive.js';
import { getSettings, recruitmentRecordsOf, roundKey, safeCustomer, syncInterviewWithMembership } from './interviews.js';
import { computeMembershipValidity, correctAccount, emailsOn } from './memberAuth.js';
import { touch } from './live.js';
import { KINDS, getRecord, saveRecord } from './records.js';
import { hdel, hfind, hget, hgetall } from './store.js';
import { correctAnswers } from '../../src/utils/dhyuthi.js';
import { byStudent, compareSigns, dayOf, membershipDetails, nearIn, rollOf, signatureOf, signsOf } from '../../src/utils/duplicates.js';
import { membershipEnds } from '../../src/utils/plans.js';
import { planMatchesYear } from '../../src/utils/pricing.js';
import { STUDY_YEARS, rollYear, yearByRoll, yearIn } from '../../src/utils/studyYear.js';

export const isPaid = (rec) => rec?.status === 'paid' || rec?.status === 'confirmed';
export const dateText = (iso) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }) : '';

/* ------------------------------------------------------------------ Dates */

export function parseFlexibleDate(value) {
  const s = String(value || '').trim();
  if (!s) return null;
  const atNoon = (yyyy, mm, dd) => {
    const d = new Date(`${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T12:00:00.000Z`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmy) return atNoon(dmy[3], dmy[2], dmy[1]);
  const ymd = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(s);
  if (ymd) return atNoon(ymd[1], ymd[2], ymd[3]);
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** A day an admin typed. Refuses what cannot be right, such as year 0202. `what`: "they were accepted" */
function dayFrom(value, what, { mayCome } = {}) {
  const iso = parseFlexibleDate(value);
  if (!iso || !/^20\d\d-/.test(iso)) throw httpError(400, `Enter the day ${what}.`);
  if (!mayCome && dayOf(iso) > dayOf(Date.now())) throw httpError(400, `The day ${what} is still to come (${dateText(iso)}). Please check the date.`);
  return iso;
}

const ACCEPTED = 'they were accepted';
const ENDS = 'the membership ends';
function refuseEndBefore(acceptedAt, expiresAt) {
  if (dayOf(expiresAt) <= dayOf(acceptedAt)) throw httpError(400, `The membership has to end after the day ${ACCEPTED} (${dateText(acceptedAt)}).`);
}

/** For the dates typed when memberships are accepted. An empty one is today, or worked out from the plan. */
export function checkDates({ acceptedAt, expiresAt }) {
  const from = acceptedAt ? dayFrom(acceptedAt, ACCEPTED) : new Date().toISOString();
  if (expiresAt) refuseEndBefore(from, dayFrom(expiresAt, ENDS, { mayCome: true }));
}

/* ------------------------------------------------------------------ Saving */

/** The active membership of an accepted application. The full KYC stays in the application only. */
export function activeCopyOf(rec) {
  const { aadharNumber: _keptOut, ...customer } = rec.customer || {};
  const acceptedAt = rec.acceptedAt || rec.paidAt || rec.createdAt;
  return {
    id: rec.id,
    kind: 'active_member',
    applicationId: rec.id,
    ieteMemberId: clean(rec.ieteMemberId, 60),
    status: rec.status === 'confirmed' ? 'confirmed' : 'paid',
    hqStatus: 'accepted',
    source: rec.source || 'hq_accepted',
    paymentId: rec.paymentId || '',
    paymentMode: rec.paymentMode || 'offline',
    planId: rec.planId || '',
    planName: rec.planName || 'IETE-ISF Membership',
    amount: Number(rec.amount || 0),
    customer,
    ...(rec.yearSetAt && { yearSetAt: rec.yearSetAt }),
    ...(rec.due && { due: rec.due }),
    ...(rec.rollNoBefore && { rollNoBefore: rec.rollNoBefore, rollNoChangedAt: rec.rollNoChangedAt }),
    cardIssued: Boolean(rec.cardIssued),
    certificateIssued: Boolean(rec.certificateIssued),
    certificateTitle: rec.certificateTitle || '',
    certificateUrl: rec.certificateUrl || '',
    appliedAt: rec.appliedAt || rec.paidAt || rec.createdAt,
    acceptedAt,
    activatedAt: acceptedAt,
    expiresAt: rec.expiresAt || membershipEnds(acceptedAt, rec),
    createdAt: acceptedAt,
  };
}

/**
 * Saves a membership, and its details everywhere else they are kept. The recruitment form and the
 * interview keep the year the student was in then, unless that year was corrected (`yearToo`).
 * `gone`: emails taken off the membership, which must not stay in the copies.
 */
export async function saveMembership(rec, { yearToo = false, gone = [] } = {}) {
  const saved = await saveRecord(rec);
  const { year, ...details } = safeCustomer(saved.customer);
  const copies = await Promise.all([KINDS.recruitment, KINDS.interview].map((c) => hfind(c, 'candidateId', saved.applicationId || saved.id)));
  await Promise.all([
    ...(saved.kind === 'membership' && saved.hqStatus === 'accepted' ? [saveRecord(activeCopyOf(saved))] : []),
    ...copies.flat().map((copy) => saveRecord({ ...copy, customer: { ...copy.customer, ...Object.fromEntries(gone.map((key) => [key, undefined])), ...details, ...(yearToo && { year }) } })),
  ]);
  return saved;
}

/** IETE HQ accepted this student: saves the decision and their active membership, and tells them. */
export async function acceptMembership(rec, { sendEmails = true, ...body }) {
  const restored = rec.hqStatus !== 'accepted';
  const acceptedAt = parseFlexibleDate(body.acceptedAt) || new Date().toISOString();
  const expiresAt = parseFlexibleDate(body.expiresAt) || membershipEnds(acceptedAt, rec, (await getRecentContent()).membershipPlans);
  const ieteMemberId = clean(body.ieteMemberId ?? rec.ieteMemberId ?? '', 60);
  Object.assign(rec, { hqStatus: 'accepted', acceptedAt, expiresAt, ieteMemberId, rejectedAt: '', rejectionReason: '', stoppedAt: '' });
  if (!rec.appliedAt) rec.appliedAt = rec.paidAt || rec.createdAt;
  const record = await saveRecord(rec);
  const activeRecord = await saveRecord(activeCopyOf(record));
  await syncInterviewWithMembership(record.id, { restored });
  if (sendEmails) await sendMembershipDecisionEmail(record, { decision: 'accepted', acceptedAt, expiresAt, ieteMemberId });
  return { record, activeRecord };
}

/** IETE HQ said no: also takes back an earlier accept, with the membership and Executive Board access it gave. */
export async function rejectMembership(rec, { reason: typed, sendEmails = true }) {
  const reason = clean(typed, 300);
  Object.assign(rec, { hqStatus: 'rejected', rejectedAt: new Date().toISOString(), rejectionReason: reason });
  if (!rec.appliedAt) rec.appliedAt = rec.paidAt || rec.createdAt;
  const record = await saveRecord(rec);
  await hdel(KINDS.activeMember, rec.id).catch(() => {});
  await syncInterviewWithMembership(rec.id, { rejected: true, rejectionReason: reason });
  if (sendEmails) await sendMembershipDecisionEmail(record, { decision: 'rejected', reason });
  return record;
}

/**
 * There is no answer from IETE HQ: 'applied' is New, 'in_process' was sent to them. Also undoes an accept or
 * reject pressed by mistake. An accepted member stops being one, but their form, times and marks stay saved.
 */
export async function undecide(rec, hqStatus) {
  if (rec.hqStatus === hqStatus) return rec;
  const now = new Date().toISOString();
  Object.assign(rec, {
    hqStatus, processingAt: hqStatus === 'in_process' ? now : '', acceptedAt: '', expiresAt: '', rejectedAt: '', rejectionReason: '',
    // A place on the Executive Board needs a membership, until this one is accepted again
    stoppedAt: rec.hqStatus === 'accepted' ? now : rec.stoppedAt || '',
  });
  if (!rec.appliedAt) rec.appliedAt = rec.paidAt || rec.createdAt;
  await saveRecord(rec);
  await hdel(KINDS.activeMember, rec.id);
  return rec;
}
export const processMembership = (rec) => undecide(rec, 'in_process');

/** For an application that is cancelled or not paid after all: nobody is a member with it. */
export const endMembership = (rec) => (rec.hqStatus === 'accepted' ? undecide(rec, 'applied') : rec);

/** Changes many applications, five at a time. Deleted and unpaid ones are skipped. */
export async function changeMany(ids, change) {
  const list = Array.isArray(ids) ? [...new Set(ids.map(String).filter(Boolean))] : [];
  if (!list.length) throw httpError(400, 'Select at least one application.');
  if (list.length > 200) throw httpError(400, 'Please update up to 200 applications at a time.');
  const changed = await inGroups(list, 5, async (id) => {
    const rec = await getRecord('membership', id).catch(() => null);
    return rec && isPaid(rec) ? change(rec) : null;
  });
  const records = changed.filter(Boolean);
  return { records, updated: records.length, skipped: list.length - records.length };
}

/* ------------------------------------------------------------------ Finding a student */

/** Where a paid membership stands: member | waiting (for IETE HQ) | expired | rejected. */
export function standingOf(rec) {
  if (rec.hqStatus === 'rejected') return 'rejected';
  if (rec.kind === 'membership' && rec.hqStatus !== 'accepted') return 'waiting';
  return computeMembershipValidity(rec).isExpired ? 'expired' : 'member';
}
/** A student has one of these at most. Ended and rejected ones do not stand in the way of a new application. */
export const isLive = ({ standing }) => standing === 'member' || standing === 'waiting';
const ORDER = { member: 0, waiting: 1, expired: 2, rejected: 2 };

/**
 * Every paid membership: { members: [{ rec, standing, signs }], unpaid: roll numbers, stopped: Map of the others }. When a student
 * has more than one, the one that counts comes first: a valid one, one that waits, or else the newest.
 */
export async function loadMembers() {
  const [apps, active] = await Promise.all([hgetall(KINDS.membership), hgetall(KINDS.activeMember)]);
  const known = new Set(apps.map((m) => m.id));
  // Members added straight to the active list have no application
  const members = [...apps, ...active.filter((a) => !known.has(a.applicationId || a.id))]
    .filter(isPaid)
    .map((rec) => ({ rec, standing: standingOf(rec), signs: signsOf(membershipDetails(rec)) }))
    .sort((a, b) => ORDER[a.standing] - ORDER[b.standing] || String(b.rec.appliedAt || b.rec.createdAt || '').localeCompare(String(a.rec.appliedAt || a.rec.createdAt || '')));
  return { members, stopped: new Map(apps.filter((m) => !isPaid(m)).map((m) => [m.id, m])), unpaid: new Set(apps.filter((m) => m.status === 'pending').map((m) => rollOf(m.customer?.rollNo))) };
}

const indexes = new WeakMap(); // one per list of members, made when it is first needed

/** The members who share anything with these details, in the order of the list. */
function membersNear(members, signs) {
  if (!indexes.has(members)) indexes.set(members, nearIn(members.map((m) => m.signs)));
  return indexes.get(members)(signs).map((i) => members[i]);
}

/**
 * The membership of a student: { rec, standing, kind, why } or null. `people` is one set of details, or
 * several answers of theirs with the newest first. The one with their roll number wins over one that is
 * only remembered as theirs. With `likely: false` nobody is guessed.
 */
export function findMember(members, people, { likely = true } = {}) {
  let best = null;
  const rank = (found, member, mine) => (found.kind === 'likely' ? 1 : member.signs.roll === mine.roll ? 3 : 2);
  for (const mine of [people].flat().map(signsOf)) {
    for (const member of membersNear(members, mine)) {
      const found = compareSigns(member.signs, mine);
      if (!found || found.kind === 'clash' || (found.kind === 'likely' && !likely)) continue;
      const points = rank(found, member, mine);
      if (points > (best?.points || 0)) best = { ...member, ...found, points };
      if (points === 3) return best;
    }
  }
  return best;
}

/** Another student (not `except`) who has this roll number already, so one of the two is wrong. */
export function otherWithRoll(members, person, except) {
  const roll = rollOf(person.rollNo);
  return roll ? members.find((m) => m.signs.roll === roll && isLive(m) && m.rec !== except)?.rec : undefined;
}

/**
 * Remembers that all of these people are the student of this record, for those who would not surely be
 * recognised: a sheet still has the roll number or the name they typed wrong.
 */
export function rememberAs(rec, people) {
  const mine = signsOf(membershipDetails(rec));
  const more = people.map(signsOf).filter((signs) => signs.roll && compareSigns(mine, signs)?.kind !== 'same').map(signatureOf);
  if (more.length) rec.alsoKnownAs = [...new Set([...mine.also, ...more])];
  return rec;
}

const nameOf = (rec) => rec.customer?.sscName || rec.customer?.name || rec.id;
const idOf = (rec) => rec.applicationId || rec.id;

/** One student has one application. Throws when this one would be the second. For the checkout. */
export async function refuseSecondApplication({ email, rollNo }) {
  const { members } = await loadMembers();
  const mine = members.find((m) => isLive(m) && emailsOn(m.rec).includes(email));
  if (mine) {
    throw httpError(409, mine.standing === 'member'
      ? 'You are already an IETE-ISF member. Your membership is in the Student Portal.'
      : 'You have already applied for IETE-ISF membership. Its status is in the Student Portal.');
  }
  if (members.some((m) => isLive(m) && m.signs.roll === rollOf(rollNo))) {
    throw httpError(409, 'There is already a membership application with this roll number. Please check the number. If it is yours, ask at the IETE desk.');
  }
}

/* ------------------------------------------------------------------ Adding and correcting */

const LENGTHS = {
  name: 100, rollNo: 30, year: 20, branch: 30, section: 20, phone: 20, email: 120, officialEmail: 120, formEmail: 120, fatherName: 100, dob: 20, address: 400,
  wing: 80, tshirtSize: 10, aadharName: 100,
};

function cleanDetails(input = {}) {
  const out = {};
  for (const [key, max] of Object.entries(LENGTHS)) if (input[key] !== undefined) out[key] = clean(input[key], max);
  for (const key of ['rollNo', 'section']) if (out[key]) out[key] = out[key].toUpperCase();
  for (const key of ['email', 'officialEmail', 'formEmail']) if (out[key]) out[key] = out[key].toLowerCase();
  return out;
}

/** Records a member who paid offline. Answers { ask } instead when they look like someone who is here already. */
export async function addMember(body) {
  const [{ content }, { members }] = await Promise.all([getPublished(), loadMembers()]);
  const plan = content.membershipPlans.find((p) => p.id === body.planId);
  const customer = { officialEmail: '', ...cleanDetails(body), wing: '', tshirtSize: '' };
  if (!customer.name || !rollOf(customer.rollNo)) throw httpError(400, 'Name and Roll No. are required.');
  if (customer.email && !isEmail(customer.email)) throw httpError(400, 'Enter a valid email, or leave it empty.');
  customer.year ||= yearByRoll(customer.rollNo);

  const live = members.filter(isLive);
  const taken = live.find((m) => m.signs.roll === rollOf(customer.rollNo));
  if (taken) throw httpError(409, `${nameOf(taken.rec)} is already here with this roll number (${taken.rec.id}). Open that one instead of adding another.`);
  const alike = live.map((m) => ({ ...m, ...compareSigns(m.signs, signsOf(customer)) })).filter((m) => m.kind);
  if (alike.length && !body.anyway) {
    const { rec, why } = alike[0];
    return { ask: `This looks like ${nameOf(rec)} (${rec.customer?.rollNo || rec.id}), who is already here${why && `: ${why}`}. Add this one as another student?` };
  }

  const now = new Date().toISOString();
  const isAccepted = body.hqStatus === 'accepted';
  const rec = {
    id: makeId('CBIT-ISF'),
    kind: 'membership',
    status: 'confirmed',
    hqStatus: isAccepted ? 'accepted' : body.hqStatus === 'in_process' ? 'in_process' : 'applied',
    processingAt: body.hqStatus === 'in_process' ? now : '',
    appliedAt: now,
    ieteMemberId: clean(body.ieteMemberId, 60),
    source: 'offline',
    paymentId: 'OFFLINE',
    paymentMode: 'offline',
    customer,
    planId: plan?.id || '',
    planName: plan?.name || 'Offline membership',
    amount: Number(body.amount) || 0,
    adminNote: clean(body.note, 500),
    ...(alike.length && { notSameAs: alike.map((m) => m.rec.id) }),
    createdAt: now,
    paidAt: now,
  };
  if (isAccepted) return acceptMembership(rec, { acceptedAt: body.acceptedAt, expiresAt: body.expiresAt });
  const record = await saveRecord(rec);
  await sendRecordConfirmationEmails(record);
  return { record };
}

/** The application, or the active membership of someone who has none. */
export const getMember = async (id) =>
  (await hget(KINDS.membership, id)) || (await hget(KINDS.activeMember, id)) || (await hfind(KINDS.activeMember, 'applicationId', id))[0] || null;

/** Google Form answers get their plan and fee from the year, so those follow a corrected year until HQ accepted them. */
export function planForYear(rec, plans) {
  if (rec.source !== 'google_form' || rec.paymentMode === 'live' || rec.hqStatus === 'accepted') return;
  const plan = plans.find((p) => planMatchesYear(p, rec.customer.year));
  if (!plan) return;
  Object.assign(rec, { planId: plan.id, planName: plan.name, amount: Number(plan.price) || 0 });
  if (rec.due?.planId === plan.id) delete rec.due;
}

/* What an admin can correct about the membership itself: texts with their longest length, and days */
const TEXTS = { ieteMemberId: 60, adminNote: 500, rejectionReason: 300, utr: 60, transactionId: 60 };
const DAYS = { appliedAt: 'they applied', processingAt: 'the application went to IETE HQ', acceptedAt: ACCEPTED, expiresAt: ENDS, rejectedAt: 'the application was rejected' };
const ONLY_WHILE = { processingAt: 'in_process', acceptedAt: 'accepted', expiresAt: 'accepted', rejectedAt: 'rejected', rejectionReason: 'rejected' };
const PAYMENT = ['amount', 'utr', 'transactionId', 'paymentProof'];
const PAYMENT_WORDS = /^(OFFLINE|IMPORTED|GOOGLE FORM|)$/; // in the place of a payment ID when there is none

/** Google Form answers and members added by hand: the website did not get their money itself. */
const paidElsewhere = (rec) => !['live', 'simulator'].includes(rec.paymentMode);

/** What changes on the membership with these corrections: { changes, ask }. The student's own details are not part of it. */
function membershipChanges(rec, typed, plans) {
  const changes = {};
  const status = rec.kind === 'membership' ? rec.hqStatus || 'applied' : 'accepted';
  const typedKeys = Object.keys(typed).filter((key) => typed[key] !== undefined);
  if (typedKeys.some((key) => ONLY_WHILE[key] && ONLY_WHILE[key] !== status)) throw httpError(409, 'The status of this membership is another one now. Refresh this page.');
  for (const [key, max] of Object.entries(TEXTS)) {
    if (typed[key] !== undefined && clean(typed[key], max) !== String(rec[key] || '')) changes[key] = clean(typed[key], max);
  }
  if (typed.paymentProof !== undefined && cleanUrl(typed.paymentProof) !== (rec.paymentProof || '')) changes.paymentProof = cleanUrl(typed.paymentProof);
  if (typed.amount !== undefined) {
    const amount = Math.round(Number(typed.amount) * 100) / 100;
    if (!(amount >= 0 && amount <= 1000000)) throw httpError(400, 'Enter the amount as a number.');
    if (amount !== (Number(rec.amount) || 0)) changes.amount = amount;
  }
  if (typed.planId !== undefined && typed.planId !== (rec.planId || '')) {
    const plan = plans.find((p) => p.id === typed.planId);
    if (!plan) throw httpError(400, 'Choose a plan.');
    Object.assign(changes, { planId: plan.id, planName: plan.name });
  }
  if ((changes.planId || PAYMENT.some((key) => changes[key] !== undefined)) && !isPaid(rec)) throw httpError(409, 'They have not paid yet. The plan and the payment can be corrected after that.');
  if (PAYMENT.some((key) => changes[key] !== undefined) && !paidElsewhere(rec)) throw httpError(409, 'They paid on the website, so the payment is as Razorpay says and cannot be changed.');
  if (changes.utr !== undefined || changes.transactionId !== undefined) {
    const now = { ...rec, ...changes };
    if (PAYMENT_WORDS.test(rec.paymentId || '') || [rec.utr, rec.transactionId].includes(rec.paymentId)) {
      changes.paymentId = now.utr || now.transactionId || (PAYMENT_WORDS.test(rec.paymentId || '') ? rec.paymentId : 'OFFLINE');
    }
  }

  const since = { ...rec, acceptedAt: rec.acceptedAt || rec.activatedAt };
  for (const [key, what] of Object.entries(DAYS)) {
    if (typed[key] === undefined || (key === 'expiresAt' && !typed[key])) continue;
    const iso = parseFlexibleDate(typed[key]);
    if (iso && dayOf(iso) === dayOf(since[key])) continue;
    changes[key] = dayFrom(typed[key], what, { mayCome: key === 'expiresAt' });
  }
  if (status !== 'accepted') return { changes, ask: '' };

  // The end follows the accepted day and the plan, unless somebody chose another one
  const usual = (r) => membershipEnds(r.acceptedAt, r, plans);
  const next = () => ({ ...since, ...changes });
  const isUsual = !since.expiresAt || dayOf(since.expiresAt) === dayOf(usual(since));
  if (typed.expiresAt === '' || (typed.expiresAt === undefined && isUsual && (changes.acceptedAt || changes.planId))) changes.expiresAt = usual(next());
  if (!changes.acceptedAt && !changes.expiresAt) return { changes, ask: '' };
  const { acceptedAt, expiresAt } = next();
  refuseEndBefore(acceptedAt, expiresAt || usual(next()));
  const ends = computeMembershipValidity(next()).isExpired && !computeMembershipValidity(since).isExpired;
  return { changes, ask: ends ? `With these dates the membership ended on ${dateText(expiresAt)}, so they are not a member any more. Save it anyway?` : '' };
}

/** The other emails they sign in with, typed in one line. */
function emailList(value) {
  const list = [...new Set((Array.isArray(value) ? value : String(value || '').split(/[\s,;]+/)).map((email) => clean(email, 120).toLowerCase()).filter(Boolean))];
  const wrong = list.find((email) => !isEmail(email));
  if (wrong) throw httpError(400, `${wrong} is not a valid email.`);
  return list.slice(0, 10);
}

/** Corrected answers of the recruitment form of this round. Returns the step that saves them, so nothing is saved when one is refused. */
async function answersOf(candidateId, typed) {
  const settings = await getSettings();
  const id = `${roundKey(settings.round)}__${candidateId}`;
  const form = await hget(KINDS.recruitment, id);
  if (!form) throw httpError(404, 'Their recruitment form is not here any more. Refresh this page.');
  const { answers, error } = correctAnswers(form.answers, settings.recruitment.questions, typed);
  if (error) throw httpError(400, error);
  return async () => {
    await saveRecord({ ...((await hget(KINDS.recruitment, id)) || form), answers });
    // Their choices decide which scorecards the team heads get
    touch('forms');
  };
}

/**
 * The admin corrects anything about a student: { id, details, answers, anyway }. `id` is a membership, or an
 * Executive Board member added by hand. `details` are their own and those of the membership, `answers` those
 * of the recruitment form. Changes every copy, and the same mistake in their own account.
 * Answers { record, note } or, when something should be checked first, { ask }.
 */
export async function editStudent(body) {
  const id = String(body.id || '');
  const rec = await getMember(id);
  const interviews = rec ? [] : await hfind(KINDS.interview, 'candidateId', id);
  const now = new Date().toISOString();
  const current = rec || interviews[0];
  if (!current) throw httpError(404, 'This student is not here any more. Refresh this page.');

  const before = rec ? membershipDetails(rec) : { ...current.customer };
  const changes = Object.fromEntries(Object.entries(cleanDetails(body.details)).filter(([key, value]) => value !== String(before[key] ?? '')));
  if (changes.name === '') throw httpError(400, 'Enter their name.');
  if (changes.rollNo !== undefined && rollOf(changes.rollNo).length < 4) throw httpError(400, 'Enter their roll number.');
  if (changes.email !== undefined && !isEmail(changes.email)) throw httpError(400, 'Enter a valid email. They sign in with it.');
  if (changes.officialEmail && !isEmail(changes.officialEmail)) throw httpError(400, 'Enter a valid official email, or leave it empty.');
  if (changes.formEmail && !isEmail(changes.formEmail)) throw httpError(400, 'Enter a valid email of the Google account, or leave it empty.');
  if (changes.year !== undefined && !STUDY_YEARS.includes(changes.year)) throw httpError(400, 'Choose the year of study.');
  const typed = body.details || {};
  if (typed.otherEmails !== undefined) {
    const others = emailList(typed.otherEmails);
    if (others.join() !== (before.otherEmails || []).join()) changes.otherEmails = others;
  }
  if (typed.aadharNumber !== undefined) {
    const digits = String(typed.aadharNumber).replace(/\D/g, '');
    if (digits.length !== 12) throw httpError(400, 'An Aadhaar number has 12 digits.');
    if (rec?.kind !== 'membership' || rec.aadhaarPurgedAt) throw httpError(409, 'The Aadhaar details of this student were deleted, so there is no number to correct.');
    if (formatAadhar(digits) !== before.aadharNumber) Object.assign(changes, { aadharNumber: formatAadhar(digits), aadharMasked: maskAadhar(digits) });
  }
  const plans = rec ? (await getPublished()).content.membershipPlans || [] : [];
  const { changes: more, ask } = rec ? membershipChanges(rec, typed, plans) : { changes: {}, ask: '' };
  const saveAnswers = Object.keys(body.answers || {}).length ? await answersOf(id, body.answers) : null;
  // Saving a year the roll number does not agree with means that it is right, so the lists stop pointing it out
  const says = rollYear(changes.rollNo ?? before.rollNo);
  const yearSure = says > 0 && says !== yearIn(changes.year ?? before.year);
  if (!Object.keys({ ...changes, ...more }).length && !saveAnswers && (!rec || Boolean(rec.yearSure) === yearSure)) return { record: current };
  const questions = [ask];

  if (rec && isPaid(rec) && isLive({ standing: standingOf(rec) }) && (changes.rollNo || changes.email)) {
    const others = (await loadMembers()).members.filter((m) => isLive(m) && idOf(m.rec) !== idOf(rec));
    const taken = changes.rollNo && others.find((m) => m.signs.roll === rollOf(changes.rollNo));
    if (taken) throw httpError(409, `${nameOf(taken.rec)} has this roll number already (${taken.rec.id}). If it is the same student, keep one of the two records and delete the other.`);
    const shares = changes.email && others.find((m) => emailsOn(m.rec).includes(changes.email));
    if (shares) questions.push(`${nameOf(shares.rec)} has the same email. Whoever signs in with it sees both memberships. Save it anyway?`);
  }
  if (!body.anyway && questions.some(Boolean)) return { ask: questions.filter(Boolean).join('\n\n') };

  const emails = new Set([...emailsOn(current), ...[changes.email, changes.officialEmail].filter(Boolean)]);
  const put = (customer = {}) => ({ ...customer, ...changes, ...(changes.name && customer.sscName !== undefined && { sscName: changes.name }) });
  let record = current;
  if (rec) {
    // The year of study counts from the day they applied, so it must not move with a corrected day
    if (more.appliedAt && !rec.yearSetAt) rec.yearSetAt = rec.appliedAt || rec.paidAt || rec.createdAt;
    Object.assign(rec, more, { customer: put(rec.customer), checkedAt: now, yearSure });
    if (more.acceptedAt && rec.kind === 'active_member') rec.activatedAt = more.acceptedAt;
    rememberAs(rec, [before]); // so that an uploaded sheet with the old roll number does not add them again
    if (changes.year) {
      rec.yearSetAt = now;
      if (!more.planId) planForYear(rec, plans);
    }
    if (changes.year || (rec.due && (more.planId || more.amount !== undefined || more.appliedAt))) setDue(rec, plans);
    const gone = ['formEmail', 'otherEmails'].filter((key) => changes[key] !== undefined && !changes[key].length);
    record = await saveMembership(rec, { yearToo: Boolean(changes.year), gone });
  } else {
    [record] = await Promise.all(interviews.map((row) => saveRecord({ ...row, customer: put(row.customer) })));
  }
  await saveAnswers?.();
  const notes = await Promise.all([...emails].map((email) => correctAccount(email, before, changes)));
  return { record, note: [changes.year && rec ? dueNote(rec) : '', ...notes].filter(Boolean).join(' ') };
}

/** The admin puts another photo in the place of the one the student sent: { id, slot, dataUrl }. The old one is deleted. */
export async function replacePhoto({ id, slot, dataUrl }) {
  if (!['passport', 'aadhaarFront', 'aadhaarBack'].includes(slot)) throw httpError(400, 'Invalid photo slot.');
  const { rollNo, sscName, name } = (await getRecord('membership', id)).customer || {};
  const uploaded = await uploadKycFile({ slot, rollNo, studentName: sscName || name, ...photoFrom(dataUrl) });
  // Read again: sending the photo to Google Drive takes a while
  const rec = await getRecord('membership', id);
  const old = rec.kyc?.[slot];
  if (slot !== 'passport' && rec.aadhaarPurgedAt) {
    await deleteKycFile(uploaded).catch(() => {});
    throw httpError(409, 'The Aadhaar details of this student were deleted, so there is no photo to replace.');
  }
  const record = await saveRecord({ ...rec, kyc: { ...rec.kyc, [slot]: { slot, ...uploaded } } });
  if (old?.fileId) await deleteKycFile(old).catch(() => {});
  return { record };
}

/* ------------------------------------------------------------------ Two records of one student */

const DECISIONS = ['rejected', 'applied', 'in_process', 'accepted'];
const decisionOf = (rec) => (rec.kind === 'membership' ? DECISIONS.indexOf(rec.hqStatus || 'applied') : 3);

/** Fills the empty details of one object from another. */
export function fillEmpty(target, source, keys = Object.keys(source || {})) {
  for (const key of keys) if (!target[key] && source?.[key]) target[key] = source[key];
  return target;
}

/** Lets someone go on signing in with an email they used until now. */
export function keepEmails(customer, emails) {
  const mine = emailsOn({ customer });
  const more = emails.filter((email) => !mine.includes(email));
  if (more.length) customer.otherEmails = [...(customer.otherEmails || []), ...more];
}

/**
 * Puts records of the same student together: { keep, remove: [ids] }. The one to keep gets what it does
 * not have yet, the best answer from IETE HQ, and a note about the other payment. The rest is deleted.
 */
export async function mergeMembers({ keep, remove }) {
  const ids = [...new Set([keep, ...(Array.isArray(remove) ? remove : [])].map((id) => String(id || '')).filter(Boolean))];
  if (ids.length < 2) throw httpError(400, 'Choose which record to keep.');
  const records = await Promise.all(ids.map(getMember));
  if (records.some((rec) => !rec || !isPaid(rec))) throw httpError(404, 'One of these records is not here any more. Refresh this page.');
  if (byStudent(records, membershipDetails).length > 1) throw httpError(400, 'These records do not look like the same student.');
  const [kept, ...others] = records;
  const removed = others.map(membershipDetails);
  const wasAccepted = kept.hqStatus === 'accepted';

  if (kept.kind !== 'membership' && others.some((rec) => rec.kind === 'membership')) {
    throw httpError(400, 'Please keep the other one: it has the application with the photos.');
  }
  // The form, the interview and the marks belong to one record and cannot be moved
  const [mine, ...theirs] = await Promise.all(records.map((rec) => recruitmentRecordsOf(idOf(rec))));
  others.forEach((rec, i) => {
    const what = [['marks', 'the interview marks'], ['interviews', 'the interview'], ['forms', 'the recruitment form']].find(([key]) => theirs[i][key] && !mine[key])?.[1];
    if (what) throw httpError(400, `Please keep ${rec.id}: ${what} of this student belongs to it.`);
  });

  kept.customer = { ...kept.customer };
  if (kept.kind === 'membership') kept.kyc = { ...kept.kyc };
  for (const rec of others) {
    const { otherEmails: _merged, ...customer } = rec.customer || {};
    const emails = emailsOn(rec);
    const isPurged = kept.aadhaarPurgedAt || rec.aadhaarPurgedAt;
    if (!kept.customer.year) kept.yearSetAt = rec.yearSetAt || rec.appliedAt || rec.createdAt || '';
    fillEmpty(kept.customer, customer, Object.keys(customer).filter((key) => !(isPurged && key === 'aadharNumber')));
    keepEmails(kept.customer, emails);
    if (kept.kind === 'membership') fillEmpty(kept.kyc, rec.kyc);
    fillEmpty(kept, rec, ['ieteMemberId', 'certificateTitle', 'certificateUrl', 'utr', 'transactionId', 'paymentProof']);
    for (const key of ['cardIssued', 'certificateIssued']) kept[key] = Boolean(kept[key] || rec[key]);
    if (decisionOf(rec) > decisionOf(kept)) {
      Object.assign(kept, Object.fromEntries(['hqStatus', 'processingAt', 'acceptedAt', 'expiresAt', 'rejectedAt', 'rejectionReason'].map((key) => [key, rec[key] || ''])));
    }
    const paid = rec.amount > 0 && `Also paid ₹${rec.amount} on ${dateText(rec.paidAt || rec.createdAt)} (${rec.paymentId || rec.paymentMode || 'no payment ID'}).`;
    // The other payment was for the right plan, so nothing is left to pay
    if (kept.due && !rec.due && rec.planId === kept.due.planId) {
      Object.assign(kept, { planId: rec.planId, planName: rec.planName, amount: Number(rec.amount) || 0 });
      delete kept.due;
    }
    kept.adminNote = clean([kept.adminNote, rec.adminNote, paid, `Put together with ${rec.id}.`].filter(Boolean).join(' '), 500);
  }
  if (kept.kind === 'membership') kept.hqStatus ||= 'applied';
  kept.alsoKnownAs = [...new Set([kept, ...others].flatMap((rec) => rec.alsoKnownAs || []))];
  const record = await saveMembership(rememberAs(kept, removed));
  if (record.hqStatus === 'accepted' && !wasAccepted) await syncInterviewWithMembership(idOf(record), { restored: true });
  const files = new Set(Object.values(kept.kyc || {}).map((file) => file?.fileId).filter(Boolean));
  let filesLeft = 0;
  for (const rec of others) filesLeft += (await deleteMember(idOf(rec), { keepFiles: files }))?.filesLeft || 0;
  return { record, filesLeft };
}

/** The admin looked at these records: they are different students. */
export async function keepApart({ ids }) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))];
  const records = (await Promise.all(list.map(getMember))).filter(Boolean);
  if (records.length < 2) throw httpError(404, 'One of these records is not here any more. Refresh this page.');
  return {
    records: await Promise.all(records.map((rec) =>
      saveRecord({ ...rec, notSameAs: [...new Set([...(rec.notSameAs || []), ...records.filter((r) => r !== rec).map((r) => r.id)])] }))),
  };
}
