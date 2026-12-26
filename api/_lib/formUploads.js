/**
 * Uploads of the club's Google Form answers, from the admin panel.
 *
 * The browser reads the spreadsheet and sends plain rows. Students are matched by roll number, so the
 * same sheet can be uploaded again and again: new students are added, empty details are filled in, and
 * nothing the admin decided or corrected is changed. Nobody is accepted by an upload, and no emails are sent.
 *
 * With `dryRun` nothing is saved: the admin first sees what would happen to each row.
 */
import { clean, httpError, isEmail, makeId } from './http.js';
import { getPublished } from './content.js';
import { formatAadhar, maskAadhar } from './gdrive.js';
import { getSettings, roundKey, safeCustomer } from './interviews.js';
import { computeMembershipValidity, normalizeRollNo } from './memberAuth.js';
import { KINDS, saveRecord } from './records.js';
import { hfind, hget, hgetall } from './store.js';
import { planMatchesYear } from '../../src/utils/pricing.js';
import { RECRUITMENT_YEAR, currentStudyYear, yearIn, yearName } from '../../src/utils/recruitment.js';

const isPaid = (rec) => rec?.status === 'paid' || rec?.status === 'confirmed';
const isoOr = (value, otherwise) => (value && !Number.isNaN(new Date(value).getTime()) ? new Date(value).toISOString() : otherwise);
const emailOr = (value) => {
  const email = clean(value, 120).toLowerCase();
  return isEmail(email) ? email : '';
};

/** Photos and receipts stay in the Google Drive of whoever made the form; the website keeps the link. */
function driveLink(value) {
  try {
    const url = new URL(clean(value, 400));
    return url.protocol === 'https:' && /^(drive|docs)\.google\.com$/.test(url.hostname) ? url.href : '';
  } catch {
    return '';
  }
}

function checkRows(rows) {
  if (!Array.isArray(rows) || !rows.length) throw httpError(400, 'This file has no answers.');
  if (rows.length > 300) throw httpError(400, 'Please upload up to 300 rows at a time.');
  return rows.map((row) => (row && typeof row === 'object' ? row : {}));
}

/** The application that counts for each roll number: the accepted one, or else the newest. */
function membershipByRoll(apps, active) {
  const known = new Set(apps.map((m) => m.id));
  const rank = (m) => `${m.hqStatus === 'accepted' ? 1 : 0}${m.appliedAt || m.createdAt || ''}`;
  const byRoll = new Map();
  // Members added straight to the active list have no application
  for (const m of [...apps, ...active.filter((a) => !known.has(a.applicationId || a.id))].filter(isPaid)) {
    const roll = normalizeRollNo(m.customer?.rollNo);
    if (roll && (!byRoll.has(roll) || rank(m) > rank(byRoll.get(roll)))) byRoll.set(roll, m);
  }
  return byRoll;
}

/** What is wrong with the roll number itself, if anything. */
function rollProblem(row) {
  if (/^\d(\.\d+)?E\+?\d+$/i.test(String(row.rollNo || '').trim())) return 'Excel shortened this roll number. Download the sheet again as .xlsx and upload that file.';
  return normalizeRollNo(row.rollNo) ? '' : 'No roll number.';
}

/* ------------------------------------------------------------------ Membership form */

function applicationFrom(row, plans, hqStatus, now) {
  const digits = String(row.aadharNumber || '').replace(/\D/g, '');
  const name = clean(row.name, 100);
  const email = emailOr(row.email) || emailOr(row.formEmail);
  const formEmail = emailOr(row.formEmail);
  const year = yearName(yearIn(row.year));
  const plan = plans.find((p) => planMatchesYear(p, year));
  const sentAt = isoOr(row.submittedAt, now);
  const link = (value) => driveLink(value) && { webViewLink: driveLink(value) };
  const [front, back] = Array.isArray(row.aadhaar) ? row.aadhaar : [];
  const transactionId = clean(row.transactionId, 60);
  const utr = clean(row.utr, 60);
  return {
    id: makeId('CBIT-ISF'),
    kind: 'membership',
    status: 'confirmed',
    hqStatus,
    processingAt: hqStatus === 'in_process' ? now : '',
    source: 'google_form',
    customer: {
      name, sscName: name, email, officialEmail: emailOr(row.officialEmail),
      ...(formEmail && formEmail !== email && { formEmail }),
      rollNo: clean(row.rollNo, 30).toUpperCase(), fatherName: clean(row.fatherName, 100),
      dob: /^\d{4}-\d\d-\d\d$/.test(row.dob) ? row.dob : clean(row.dob, 20), address: clean(row.address, 400), phone: clean(row.phone, 20),
      year, branch: clean(row.branch, 30), section: clean(row.section, 20).toUpperCase(),
      aadharName: clean(row.aadharName, 100), aadharNumber: formatAadhar(digits), aadharMasked: maskAadhar(digits), wing: '', tshirtSize: '',
    },
    kyc: Object.fromEntries(Object.entries({ passport: link(row.passport), aadhaarFront: link(front), aadhaarBack: link(back) }).filter(([, v]) => v)),
    planId: plan?.id || '',
    planName: plan?.name || 'IETE-ISF Membership',
    amount: Number(plan?.price) || 0,
    paymentId: utr || transactionId || 'GOOGLE FORM',
    paymentMode: 'imported',
    transactionId,
    utr,
    paymentProof: driveLink(row.paymentProof),
    appliedAt: sentAt,
    paidAt: sentAt,
    createdAt: sentAt,
  };
}

/** Fills in what is still empty. Returns whether anything was. */
function fillIn(rec, from) {
  let filled = false;
  const fill = (target, source, keys) => {
    for (const key of keys) {
      if (target[key] || !source[key]) continue;
      target[key] = source[key];
      filled = true;
      if (key === 'year') rec.yearSetAt = from.appliedAt;
    }
  };
  // Aadhaar details the admin deleted stay deleted
  const allowed = (key) => !rec.aadhaarPurgedAt || !/^aadh?a+r(Number|Front|Back)$/i.test(key);
  rec.customer = { ...rec.customer };
  rec.kyc = { ...rec.kyc };
  fill(rec.customer, from.customer, Object.keys(from.customer).filter(allowed));
  fill(rec.kyc, from.kyc, Object.keys(from.kyc).filter(allowed));
  fill(rec, from, ['transactionId', 'utr', 'paymentProof']);
  return filled;
}

/** Body: { rows, hqStatus: applied | in_process, dryRun }. Returns one result per row. */
export async function uploadApplications(body) {
  const rows = checkRows(body.rows);
  const hqStatus = body.hqStatus === 'in_process' ? 'in_process' : 'applied';
  const [{ content }, apps, active] = await Promise.all([getPublished(), hgetall(KINDS.membership), hgetall(KINDS.activeMember)]);
  const byRoll = membershipByRoll(apps, active);
  const now = new Date().toISOString();

  // Two students with the same email or payment: worth a look, so the admin is told
  const seen = new Map();
  const marks = (rec) => [['email', rec.customer?.email], ['UTR', rec.utr]].filter(([, v]) => v).map(([what, v]) => [what, `${what}:${v}`]);
  const remember = (rec) => marks(rec).forEach(([, key]) => seen.set(key, rec.customer?.name || rec.id));
  apps.filter(isPaid).forEach(remember);

  const results = [];
  for (const row of rows) {
    const about = { row: Number(row.row) || 0, name: clean(row.name, 100), rollNo: clean(row.rollNo, 30) };
    const problem = rollProblem(row) || (about.name ? '' : 'No name.');
    if (problem) {
      results.push({ ...about, result: 'problem', note: problem });
      continue;
    }
    const roll = normalizeRollNo(row.rollNo);
    const next = applicationFrom(row, content.membershipPlans || [], hqStatus, now);
    const existing = byRoll.get(roll);
    if (existing) {
      const isApplication = existing.kind === 'membership';
      const filled = isApplication && fillIn(existing, next);
      if (filled && !body.dryRun) {
        await saveRecord(existing);
        const copy = await hget(KINDS.activeMember, existing.id);
        if (copy) {
          const { aadharNumber: _keptOut, ...customer } = existing.customer;
          await saveRecord({ ...copy, customer: { ...copy.customer, ...customer } });
        }
      }
      results.push({ ...about, result: filled ? 'filled' : 'same', note: filled ? 'Already here. Missing details are filled in.' : '' });
      continue;
    }
    const notes = [
      ...marks(next).filter(([, key]) => seen.has(key)).map(([what, key]) => `Same ${what} as ${seen.get(key)}.`),
      ...(next.customer.email ? [] : ['No valid email, so they cannot sign in yet.']),
      ...(next.customer.year ? [] : ['No year of study, so no plan or fee is set.']),
    ];
    remember(next);
    byRoll.set(roll, next);
    if (!body.dryRun) await saveRecord(next);
    results.push({ ...about, result: 'new', note: notes.join(' ') });
  }
  return { results };
}

/* ------------------------------------------------------------------ Recruitment form */

/** The other columns of the form are its questions. */
function answersFrom(list) {
  const used = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 30).flatMap((a) => {
    const label = clean(a?.label, 200);
    const value = clean(a?.value, 3000);
    if (!label || !value) return [];
    const choice = /\b([1-9])(?:st|nd|rd|th) (?:preference|choice)/i.exec(label);
    let id = choice ? `team-${choice[1]}` : `q-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`;
    while (used.has(id)) id += '-x';
    used.add(id);
    return [{ id, label: choice ? choice[0] : label, type: choice ? 'select' : /^https?:\/\/\S+$/i.test(value) ? 'url' : 'textarea', value }];
  });
}

/** Why this row cannot become a recruitment form, or ''. The same rules as for the form on the website. */
function recruitProblem(member, unpaid) {
  if (!member) return unpaid ? 'Their membership fee is not paid yet.' : 'Not in Membership applications. Upload the membership form first, or check this roll number.';
  if (member.hqStatus === 'rejected') return 'Their membership was rejected.';
  if (member.hqStatus === 'accepted' && computeMembershipValidity(member).isExpired) return 'Their membership has expired.';
  const year = currentStudyYear(member);
  if (!year) return 'Their year of study is not known. Set it under Membership applications, View details.';
  return year === RECRUITMENT_YEAR ? '' : `They are in ${yearName(year)}. Recruitment is only for ${yearName(RECRUITMENT_YEAR)}.`;
}

/** Body: { rows, dryRun }. Someone not accepted yet is saved, and becomes a candidate once they are. */
export async function uploadRecruitment(body) {
  const rows = checkRows(body.rows);
  if (rows.some((r) => (Array.isArray(r.answers) ? r.answers : []).some((a) => /a{1,2}dha{1,2}r/i.test(String(a?.label))))) {
    throw httpError(400, 'This looks like the membership form. Upload it under Membership applications.');
  }
  const settings = await getSettings();
  const round = roundKey(settings.round);
  const [apps, active, forms] = await Promise.all([hgetall(KINDS.membership), hgetall(KINDS.activeMember), hfind(KINDS.recruitment, 'round', round)]);
  const byRoll = membershipByRoll(apps, active);
  const unpaid = new Set(apps.filter((m) => m.status === 'pending').map((m) => normalizeRollNo(m.customer?.rollNo)));
  const sent = new Set(forms.flatMap((f) => [f.candidateId, normalizeRollNo(f.customer?.rollNo)]));
  const now = new Date().toISOString();

  const results = [];
  for (const row of rows) {
    const about = { row: Number(row.row) || 0, name: clean(row.name, 100), rollNo: clean(row.rollNo, 30) };
    const roll = normalizeRollNo(row.rollNo);
    const member = byRoll.get(roll);
    const answers = answersFrom(row.answers);
    const problem = rollProblem(row) || recruitProblem(member, unpaid.has(roll)) || (answers.length ? '' : 'No answers in this row.');
    if (problem) {
      results.push({ ...about, result: 'problem', note: problem });
      continue;
    }
    const candidateId = member.applicationId || member.id;
    if (sent.has(candidateId) || sent.has(roll)) {
      results.push({ ...about, result: 'same', note: '' });
      continue;
    }
    sent.add(candidateId).add(roll);
    if (!body.dryRun) {
      await saveRecord({
        id: `${round}__${candidateId}`, kind: 'recruitment', round, candidateId, status: 'submitted', source: 'google_form',
        customer: { ...safeCustomer(member.customer), year: yearName(RECRUITMENT_YEAR) },
        planName: clean(member.planName, 120), answers, submittedAt: isoOr(row.submittedAt, now), createdAt: now,
      });
    }
    const accepted = member.hqStatus === 'accepted';
    results.push({ ...about, result: accepted ? 'new' : 'waiting', note: accepted ? '' : 'Becomes a candidate once their membership is accepted.' });
  }
  return { results };
}
