/**
 * Uploads of spreadsheets from the admin panel: the answers of the club's two Google Forms, and lists of
 * members IETE HQ has already accepted.
 *
 * The browser reads the file and sends plain rows. Every student gets one record, however often they are
 * in the sheet and whatever was here before (src/utils/duplicates.js knows who is the same student):
 *   - New students are added, and empty details of those who are here already are filled in.
 *   - When the sheet and the website say different things, or two answers in the sheet do, the admin
 *     sees them side by side and chooses. Otherwise the website, or the newest answer, counts.
 *   - When it may be one student or two, only the admin can tell: nothing is saved without an answer.
 *   - What an admin has decided is not asked again (`checkedAt` and `alsoKnownAs` on the record).
 * Form answers never accept anyone, and no upload sends emails.
 *
 * Body: { rows, choices, apart, dryRun }. With `dryRun` nothing is saved: the admin looks first.
 *   choices  { [row]: 'keep' for the website, or the row to use }. Rows are the newest of each student.
 *            Both also mean "yes, the same student" where that is the question.
 *   apart    rows of students who only look like someone else. They get their own record.
 * Returns { results }, one per student: { row, rows, name, rollNo, result, note, ask }.
 */
import crypto from 'node:crypto';
import { clean, httpError, inGroups, isEmail, makeId } from './http.js';
import { getPublished } from './content.js';
import { formatAadhar, maskAadhar } from './gdrive.js';
import { getSettings, roundKey, safeCustomer } from './interviews.js';
import { touch } from './live.js';
import { computeMembershipValidity } from './memberAuth.js';
import {
  acceptMembership, activeCopyOf, dateText, findMember, isLive, keepEmails, loadMembers, otherWithRoll, parseFlexibleDate, planForYear, rememberAs, saveMembership,
} from './memberships.js';
import { KINDS, saveRecord } from './records.js';
import { hfind } from './store.js';
import { byStudent, compareSigns, differences, differentAnswers, membershipDetails, newestFirst, rollOf, sharedRolls, signsOf } from '../../src/utils/duplicates.js';
import { membershipEnds } from '../../src/utils/plans.js';
import { planMatchesYear } from '../../src/utils/pricing.js';
import { RECRUITMENT_YEAR } from '../../src/utils/recruitment.js';
import { currentStudyYear, rollYearNote, yearByRoll, yearIn, yearName } from '../../src/utils/studyYear.js';

const MAX_ROWS = 2000;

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

/** The same id for the same answer, so two people saving one sheet at the same moment cannot add a student twice. */
function idFor(row, members) {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const hash = crypto.createHash('sha256').update(`${rollOf(row.rollNo)}|${row.submittedAt || ''}`).digest();
  const id = `CBIT-ISF-${[...hash.subarray(0, 6)].map((byte) => letters[byte % letters.length]).join('')}`;
  return members.some((m) => m.rec.id === id) ? makeId('CBIT-ISF') : id;
}

/* ------------------------------------------------------------------ Rows to students */

/** What is wrong with a row, if anything. */
function rowProblem(row) {
  if (/^\d(\.\d+)?E\+?\d+$/i.test(String(row.rollNo || '').trim())) return 'Excel shortened this roll number. Download the sheet again as .xlsx and upload that file.';
  if (!rollOf(row.rollNo)) return 'No roll number.';
  return clean(row.name, 100) ? '' : 'No name.';
}

const aboutOf = (sent) => ({ row: sent[0].row, rows: sent.map((r) => r.row), name: clean(sent[0].name, 100), rollNo: clean(sent[0].rollNo, 30) });
/** "2, 5 and 9" */
const numbersOf = (rows) => rows.map((r) => r.row).sort((a, b) => a - b).join(', ').replace(/, (\d+)$/, ' and $1');

/**
 * Sorts the rows into students: { problems, students }. A student is
 * { about, sent, likely, why, apart }, `sent` being their rows with the newest first.
 */
function readStudents(body, members) {
  if (!Array.isArray(body.rows) || !body.rows.length) throw httpError(400, 'This file has no answers.');
  if (body.rows.length > MAX_ROWS) throw httpError(400, `Please upload up to ${MAX_ROWS} rows at a time.`);
  const rows = body.rows.map((row, i) => ({ ...(row && typeof row === 'object' ? row : {}), row: Number(row?.row) || i + 1, submittedAt: isoOr(row?.submittedAt, '') }));
  const apart = new Set((Array.isArray(body.apart) ? body.apart : []).map(Number));

  const problems = [];
  const problem = (sent, note) => problems.push({ ...aboutOf(sent), result: 'problem', note });
  const good = rows.filter((row) => {
    const note = rowProblem(row);
    if (note) problem([row], note);
    return !note;
  });
  // Two roll numbers that are both here already belong to two students, however alike they are
  const known = new Set(members.map((m) => m.signs.roll));
  const areKnown = (a, b) => a !== b && known.has(a) && known.has(b);
  const groups = byStudent(good, (row) => row, (a, b) => apart.has(a.row) || apart.has(b.row) || areKnown(rollOf(a.rollNo), rollOf(b.rollNo)));
  // A roll number that is wrong in the sheet, but corrected here, is not in anyone's way
  const isCorrected = (row) => {
    const found = findMember(members, row, { likely: false });
    return Boolean(found) && found.signs.roll !== rollOf(row.rollNo);
  };
  const clashes = sharedRolls(groups, (row) => row).map((list) => list.filter((row) => !isCorrected(row))).filter((list) => list.length > 1);
  const students = groups.flatMap(({ items, likely, why }) => {
    const sent = newestFirst(items);
    const clash = clashes.find((list) => list.some((row) => items.includes(row)));
    if (clash) {
      problem(sent, `Rows ${numbersOf(clash)} have the same roll number, but are not the same student. Correct it in the sheet and upload it again.`);
      return [];
    }
    return [{ about: aboutOf(sent), sent, likely, why, apart: items.some((row) => apart.has(row.row)) }];
  });
  return { problems, students };
}

/** Saves the plans, five at a time, unless it is only a look. Returns what the admin is shown. */
async function finish(body, problems, plans) {
  if (!body.dryRun) await inGroups(plans.filter((p) => p.save), 5, (p) => p.save());
  return { results: [...problems, ...plans.map(({ save, ...result }) => result)].sort((a, b) => a.row - b.row) };
}

/**
 * The question to the admin: what is known side by side, and which of it to use.
 * `here` is the website's side: { sub, keep }, `keep` being the words on its button, if it can be chosen.
 * kind 'likely' asks whether it is the same student at all, so it has no choice until the admin gives one.
 */
function askAbout({ row: id, kind, text, here, options, fields, apart, choices }) {
  const isQuestion = kind === 'likely';
  const people = [
    ...(here ? [{ id: 'keep', title: 'On the website', sub: here.sub, button: here.keep && isQuestion ? 'Same, keep website' : here.keep }] : []),
    ...options.map(({ row }, i) => ({
      id: String(row.row),
      title: `Row ${row.row}${options.length > 1 && i === 0 && row.submittedAt ? ' (newest)' : ''}`,
      sub: row.submittedAt ? `Sent ${dateText(row.submittedAt)}` : 'In your sheet',
      button: `${isQuestion ? 'Same, use' : 'Use'} row ${row.row}`,
    })),
  ];
  const chosen = String(choices?.[id] ?? '');
  const isChoice = people.some((p) => p.button && p.id === chosen);
  return { kind, text, people, fields, apart, choice: isChoice ? chosen : isQuestion ? '' : people[0].id };
}
const isOpen = (ask) => Boolean(ask) && !ask.choice;

/** Every row is surely from the student of this record. If not, only the admin can tell. */
const isSure = (found, { likely, sent }) =>
  found.kind === 'same' && (!likely || sent.every((row) => compareSigns(found.signs, signsOf(row))?.kind === 'same'));

/** That question: { text, apart }, `apart` being the other answer. `more` is what else to know about the record. */
const questionAbout = (found, { sent, why }, more = '') => (found.kind === 'likely'
  ? { text: `This may be ${nameOf(found.rec)}, who is already here${more}: ${found.why}. Is it the same student?`, apart: 'Another student' }
  : { text: `${nameOf(found.rec)} is already here${more}. Rows ${numbersOf(sent)} have ${why}. Is it one student?`, apart: 'Two students' });

/* ------------------------------------------------------------------ Memberships */

/** One row as a new membership. In a list of accepted members (`accepted`) the year is the one they are in today. */
function membershipFrom(row, { plans, hqStatus, now }) {
  const accepted = hqStatus === 'accepted';
  const digits = String(row.aadharNumber || '').replace(/\D/g, '');
  const name = clean(row.name, 100);
  const email = emailOr(row.email) || emailOr(row.formEmail);
  const formEmail = emailOr(row.formEmail);
  const rollNo = clean(row.rollNo, 30).toUpperCase();
  const acceptedAt = accepted ? parseFlexibleDate(row.acceptedAt) || now : '';
  const sentAt = row.submittedAt || acceptedAt || now;
  const year = yearName(yearIn(row.year)) || yearByRoll(rollNo, accepted ? now : sentAt);
  const typedPlan = clean(row.planName, 120);
  const plan = plans.find((p) => (accepted ? [p.id, p.name].some((x) => typedPlan && String(x).toLowerCase() === typedPlan.toLowerCase()) : planMatchesYear(p, year)));
  const planName = plan?.name || typedPlan || (accepted ? 'IETE-ISF Active Membership' : 'IETE-ISF Membership');
  const link = (value) => driveLink(value) && { webViewLink: driveLink(value) };
  const [front, back] = Array.isArray(row.aadhaar) ? row.aadhaar : [];
  const transactionId = clean(row.transactionId, 60);
  const utr = clean(row.utr, 60);
  return {
    kind: 'membership',
    status: 'confirmed',
    hqStatus,
    processingAt: hqStatus === 'in_process' ? now : '',
    source: accepted ? 'bulk_import' : 'google_form',
    customer: {
      name, sscName: name, email, officialEmail: emailOr(row.officialEmail),
      ...(formEmail && formEmail !== email && { formEmail }),
      rollNo, fatherName: clean(row.fatherName, 100),
      dob: clean(row.dob, 20), address: clean(row.address, 400), phone: clean(row.phone, 20),
      year, branch: clean(row.branch, 30), section: clean(row.section, 20).toUpperCase(),
      aadharName: clean(row.aadharName, 100), aadharNumber: formatAadhar(digits), aadharMasked: maskAadhar(digits), wing: clean(row.wing, 80), tshirtSize: '',
    },
    kyc: Object.fromEntries(Object.entries({ passport: link(row.passport), aadhaarFront: link(front), aadhaarBack: link(back) }).filter(([, v]) => v)),
    planId: plan?.id || '',
    planName,
    amount: accepted ? Number(row.amount) || 0 : Number(plan?.price) || 0,
    paymentId: utr || transactionId || (accepted ? 'IMPORTED' : 'GOOGLE FORM'),
    paymentMode: 'imported',
    transactionId,
    utr,
    paymentProof: driveLink(row.paymentProof),
    ...(accepted && {
      acceptedAt,
      expiresAt: parseFlexibleDate(row.expiresAt) || membershipEnds(acceptedAt, { planId: plan?.id, planName, customer: { year } }, plans),
      ieteMemberId: clean(row.ieteMemberId, 60),
      cardIssued: true,
      yearSetAt: now,
    }),
    appliedAt: sentAt,
    paidAt: sentAt,
    createdAt: sentAt,
  };
}

/** Dates that are written in the file, to compare. Those that were worked out are not. */
const writtenDates = (row) => ({ acceptedAt: parseFlexibleDate(row.acceptedAt) || '', expiresAt: parseFlexibleDate(row.expiresAt) || '' });

/** Every answer of a student as { row, rec, details }. Those that say the same as a newer one are left out. */
function optionsFrom(sent, ctx) {
  const all = sent.map((row) => {
    const rec = membershipFrom(row, ctx);
    return { row, rec, details: { ...membershipDetails(rec), ...writtenDates(row) } };
  });
  return all.filter((o, i) => !all.slice(0, i).some((newer) => !differences([newer.details, o.details]).length));
}

/**
 * A copy of a membership with details from the sheet: only what was empty, or with `over` everything the
 * sheet has. Null when there is nothing to change. Photos uploaded on the website always stay.
 */
function withDetails(rec, { rec: from, row }, over = false) {
  const next = { ...rec, customer: { ...rec.customer }, kyc: { ...rec.kyc } };
  let changed = false;
  const put = (target, source, keys = Object.keys(source)) => {
    for (const key of keys) {
      const value = source[key];
      if (!value || (target[key] && !(over && !target[key].fileId)) || JSON.stringify(target[key]) === JSON.stringify(value)) continue;
      // Aadhaar details an admin deleted stay deleted
      if (rec.aadhaarPurgedAt && /^aadh?a+r(Number|Front|Back)$/i.test(key)) continue;
      target[key] = value;
      changed = true;
    }
  };
  const { year, ...customer } = from.customer;
  put(next.customer, customer);
  // The year moves up by itself, so it is only written when it says something else today
  if (year && currentStudyYear(from) !== currentStudyYear(rec) && (over || !rec.customer?.year)) {
    Object.assign(next.customer, { year });
    next.yearSetAt = from.yearSetAt || from.appliedAt;
    planForYear(next, from.planId ? [{ id: from.planId, name: from.planName, price: from.amount, year }] : []);
    changed = true;
  }
  put(next, from, ['ieteMemberId']);
  if (rec.hqStatus === 'accepted') put(next, writtenDates(row));
  if (rec.kind === 'membership') {
    put(next.kyc, from.kyc);
    put(next, from, ['transactionId', 'utr', 'paymentProof']);
  } else delete next.customer.aadharNumber;
  // Someone who paid here did so signed in with this email
  if (over && rec.paymentMode !== 'imported' && rec.customer?.email) keepEmails(next.customer, [rec.customer.email]);
  return changed ? next : null;
}

/** What an admin decided about a student is not asked again. Records from a form start with that answer. */
const decidedUntil = (rec) => rec.checkedAt || (rec.source === 'google_form' ? rec.appliedAt : '') || '';

const STANDING = { member: 'Accepted', expired: 'Membership ended', rejected: 'Rejected' };
const hereText = ({ rec, standing }) =>
  [STANDING[standing] || (rec.hqStatus === 'in_process' ? 'In process' : 'New'), rec.appliedAt && `applied ${dateText(rec.appliedAt)}`].filter(Boolean).join(', ');

/** What to look at for a student who is added. `others`: everyone with the same email or payment. */
function notesFor({ rec, row }, others) {
  const year = rollYearNote({ rollNo: rec.customer.rollNo, year: rec.customer.year, at: rec.yearSetAt || rec.appliedAt, isCbit: true, about: 'them' });
  return [
    ...others.map(({ what, name }) => `Same ${what} as ${name}.`),
    ...(rec.customer.email ? [] : ['No valid email, so they cannot sign in yet.']),
    ...(rec.customer.year ? [] : [`No year of study${rec.hqStatus === 'accepted' ? '' : ', so no plan or fee is set'}.`]),
    ...(year ? [year.text] : []),
    ...(row.submittedAt && row.submittedAt > new Date().toISOString() ? ['The date of this answer is in the future.'] : []),
  ];
}

const nameOf = (rec) => rec.customer?.sscName || rec.customer?.name || rec.id;

/** What only one student should have: [[what, value], …]. */
const marksOf = (rec) => [
  ['email', rec.customer?.email], ['Aadhaar number', String(rec.customer?.aadharNumber || '').replace(/\D/g, '')], ['UTR', rec.utr],
].filter(([, value]) => value);

const EARLY_MS = 90 * 24 * 60 * 60 * 1000;

/** Their membership has ended, and this answer is about the next one. Some renew a little early. */
function isRenewal(found, { row, rec }) {
  if (found?.standing !== 'expired') return false;
  const from = rec.acceptedAt || row.submittedAt || rec.createdAt;
  return new Date(from) > new Date(computeMembershipValidity(found.rec).expiresAt) - EARLY_MS;
}

/** What happens to one student: { result, note, ask, save }. */
function planMembership(student, ctx) {
  const { about, sent, likely, why, apart } = student;
  const { members, stopped, hqStatus, choices, seen, added } = ctx;
  const options = optionsFrom(sent, ctx);
  const [newest] = options;
  const accepts = hqStatus === 'accepted';
  const found = findMember(members, sent, { likely: !apart });
  const pick = (ask) => options.find((o) => String(o.row.row) === ask?.choice);

  const owner = found?.kind !== 'same' && sent.map((row) => otherWithRoll(members, row, found?.rec)).find(Boolean);
  if (owner) {
    return { ...about, result: 'problem', note: `${nameOf(owner)} is already here with this roll number, so one of the two is wrong. Correct it in the sheet, or here with Edit, and upload again.` };
  }

  if (!found || isRenewal(found, newest)) {
    const earlier = found?.kind === 'same' && found.rec;
    const marks = marksOf(newest.rec);
    const others = earlier ? [] : marks.map(([what, value]) => ({ what, name: seen.get(`${what}:${value}`) })).filter((o) => o.name);
    marks.forEach(([what, value]) => seen.set(`${what}:${value}`, about.name));
    const times = `They ${accepts ? 'are in this list' : 'sent the form'} ${sent.length} times`;
    const ask = options.length > 1 && askAbout({
      row: about.row,
      kind: likely ? 'likely' : 'sheet',
      text: likely
        ? `These ${accepts ? 'rows' : 'answers'} have ${why}. Is it one student?`
        : `${times}, and not everything is the same. Which ${accepts ? 'row' : 'answer'} should be used?`,
      options, choices, fields: differences(options.map((o) => o.details)), apart: likely && 'Two students',
    });
    const notes = [
      ...(earlier ? [`Their earlier membership ended on ${dateText(computeMembershipValidity(earlier).expiresAt)}, so this is a new one.`] : []),
      ...notesFor(newest, others),
      ...(sent.length > 1 && !ask ? [`${times}, always the same. They are added once.`] : []),
    ];
    const { row, rec } = pick(ask) || newest;
    const mine = { id: idFor(row, members), signs: signsOf(row) };
    if (stopped.has(mine.id)) {
      return { ...about, result: 'problem', note: `Already here as ${stopped.get(mine.id).status === 'cancelled' ? 'Cancelled' : 'Payment pending'}. If that is wrong, change the status there.` };
    }
    if (!isOpen(ask)) added.push(mine);
    return {
      ...about, result: 'new', note: notes.join(' '), ...(ask && { ask }),
      ...(!isOpen(ask) && {
        save: async () => {
          // The admin said that they are different students, so they are not shown as duplicates later
          const alike = [...members.filter(isLive).map((m) => ({ id: m.rec.id, signs: m.signs })), ...added]
            .filter((other) => other !== mine && compareSigns(other.signs, mine.signs)?.kind === 'likely').map((other) => other.id);
          const saved = await saveRecord(rememberAs({
            id: mine.id, ...rec, ...(sent[0].submittedAt && { checkedAt: sent[0].submittedAt }), ...(alike.length && { notSameAs: alike }),
          }, sent));
          if (accepts) await saveRecord(activeCopyOf(saved));
        },
      }),
    };
  }

  const { rec, standing } = found;
  const isQuestion = !isSure(found, student);
  const isRejected = standing === 'rejected';
  const here = membershipDetails(rec);
  const others = options.filter((o) => isQuestion || differences([here, o.details]).length > 0);
  const isNews = !newest.row.submittedAt || newest.row.submittedAt > decidedUntil(rec);
  const rejection = `rejected${rec.rejectedAt ? ` on ${dateText(rec.rejectedAt)}` : ''}${rec.rejectionReason ? ` (${rec.rejectionReason})` : ''}`;
  const ask = (isQuestion || (isNews && (standing !== 'expired' || accepts) && (isRejected || others.includes(newest)))) && askAbout({
    row: about.row,
    kind: isQuestion ? 'likely' : isRejected ? 'rejected' : 'same',
    text: isRejected
      ? `They were ${rejection}, and are in the sheet again. ${accepts ? 'Using the sheet accepts them.' : 'Using the sheet makes it a new application.'}`
      : `${rec.paymentMode === 'live' && newest.rec.utr ? 'They paid on the website, and the form has a payment too. They may have paid twice. ' : ''}Already here, but not everything is the same. Which details should be used?`,
    here: { sub: hereText(found), keep: isRejected ? 'Leave rejected' : 'Keep website' },
    options: others.length ? others : [newest],
    choices,
    fields: differences([here, ...(others.length ? others : [newest]).map((o) => o.details)]),
    ...(isQuestion && questionAbout(found, student, isRejected ? ` and was ${rejection}` : '')),
  });
  const filled = !isQuestion && withDetails(rec, newest);
  const waits = accepts && standing === 'waiting';
  return {
    ...about,
    result: ask ? 'differs' : waits ? 'accepted' : filled ? 'filled' : 'same',
    note: '', ...(ask && { ask }),
    ...((ask || filled || waits) && !isOpen(ask) && {
      save: async () => {
        const used = pick(ask);
        // Without a question, or when the website is kept, only empty details are filled in
        const next = withDetails(rec, used || newest, Boolean(used)) || { ...rec };
        rememberAs(next, ask ? [here, ...sent] : []);
        if (ask && sent[0].submittedAt) next.checkedAt = sent[0].submittedAt;
        if (accepts && (used ? standing !== 'member' : waits)) {
          const { row } = used || newest;
          await acceptMembership(next, { acceptedAt: row.acceptedAt, expiresAt: row.expiresAt, sendEmails: false });
        } else if (used && isRejected) {
          Object.assign(next, { hqStatus, processingAt: hqStatus === 'in_process' ? new Date().toISOString() : '', rejectedAt: '', rejectionReason: '', appliedAt: used.rec.appliedAt });
        }
        await saveMembership(next);
      },
    }),
  };
}

/**
 * Also takes `hqStatus`: where new ones go. applied | in_process for form answers, or accepted for a list
 * from IETE HQ: that also accepts those who wait here, with the HQ member ID and dates in the file.
 */
export async function uploadApplications(body) {
  const hqStatus = ['in_process', 'accepted'].includes(body.hqStatus) ? body.hqStatus : 'applied';
  const [{ content }, { members, stopped }] = await Promise.all([getPublished(), loadMembers()]);
  const { problems, students } = readStudents(body, members);
  // Two students with the same email, Aadhaar number or payment: worth a look, so the admin is told
  const seen = new Map(members.flatMap(({ rec }) => marksOf(rec).map(([what, value]) => [`${what}:${value}`, nameOf(rec)])));
  const ctx = { plans: content.membershipPlans || [], members, stopped, hqStatus, choices: body.choices, seen, added: [], now: new Date().toISOString() };
  return finish(body, problems, students.map((student) => planMembership(student, ctx)));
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

/** Why this student cannot become a candidate, or ''. The same rules as for the form on the website. */
function recruitProblem(member, isUnpaid) {
  if (!member) return isUnpaid ? 'Their membership fee is not paid yet.' : 'Not in Membership applications. Upload the membership form first, or check this roll number.';
  if (member.standing === 'rejected') return 'Their membership was rejected.';
  if (member.standing === 'expired') return 'Their membership has expired.';
  const year = currentStudyYear(member.rec);
  if (!year) return 'Their year of study is not known. Set it under Membership applications: press Open, then Edit details.';
  return year === RECRUITMENT_YEAR ? '' : `They are in ${yearName(year)}. Recruitment is only for ${yearName(RECRUITMENT_YEAR)}.`;
}

function planRecruitment(student, { members, unpaid, forms, round, choices, now }) {
  const { about, sent, apart } = student;
  const personOf = ({ name, rollNo, email, phone }) => ({ name, rollNo, email, phone });
  const all = sent.map((row) => ({ row, answers: answersFrom(row.answers), person: personOf(row) }));
  const [newest] = all;

  const found = findMember(members, sent, { likely: !apart });
  const owner = found?.kind !== 'same' && sent.map((row) => otherWithRoll(members, row, found?.rec)).find(Boolean);
  const problem = owner
    ? `This roll number belongs to ${nameOf(owner)}. Correct it in the sheet and upload it again.`
    : recruitProblem(found, sent.some((row) => unpaid.has(rollOf(row.rollNo)))) || (newest.answers.length ? '' : 'No answers in this row.');
  if (problem) return { ...about, result: 'problem', note: problem };

  const member = found.rec;
  const isMember = found.standing === 'member';
  const candidateId = member.applicationId || member.id;
  const saved = forms.find((f) => f.candidateId === candidateId);
  const isNews = !saved || !newest.row.submittedAt || newest.row.submittedAt > (saved.checkedAt || saved.submittedAt);

  // Is it this student at all? If it surely is, only their answers can differ
  const isQuestion = !isSure(found, student);
  const fieldsOf = (people) => [...(isQuestion ? differences(people.map((p) => p.person)) : []), ...differentAnswers(people.map((p) => p.answers))];
  const options = all.filter((o, i) => !all.slice(0, i).some((newer) => !fieldsOf([newer, o]).length));
  const here = (saved || isQuestion) && { person: personOf(membershipDetails(member)), answers: saved?.answers || [] };
  const fields = fieldsOf([...(here ? [here] : []), ...options]);
  const ask = (isQuestion || (isNews && fields.length > 0)) && askAbout({
    row: about.row,
    kind: isQuestion ? 'likely' : saved ? 'same' : 'sheet',
    text: `They sent the form ${saved ? 'again' : `${sent.length} times`} with other answers. Which ones should count?`,
    here: here && { sub: saved ? `Sent ${dateText(saved.submittedAt)}` : hereText(found), keep: saved ? 'Keep website' : '' },
    options, choices, fields,
    ...(isQuestion && questionAbout(found, student)),
  });
  if (saved && !ask) return { ...about, result: 'same', note: '' };

  return {
    ...about,
    result: saved ? 'differs' : isMember ? 'new' : 'waiting',
    note: isMember ? '' : 'Becomes a candidate once their membership is accepted.',
    ...(ask && { ask }),
    ...(!isOpen(ask) && {
      save: async () => {
        const used = options.find((o) => String(o.row.row) === ask?.choice) || (saved ? null : newest);
        const sentAt = sent[0].submittedAt || now;
        if (ask) {
          const known = member.alsoKnownAs;
          if (rememberAs(member, sent).alsoKnownAs !== known) await saveRecord(member);
        }
        if (saved) return saveRecord({ ...saved, ...(used && { answers: used.answers, submittedAt: used.row.submittedAt || now }), checkedAt: sentAt });
        return saveRecord({
          id: `${round}__${candidateId}`, kind: 'recruitment', round, candidateId, status: 'submitted', source: 'google_form',
          customer: { ...safeCustomer(member.customer), year: yearName(RECRUITMENT_YEAR) },
          planName: clean(member.planName, 120), answers: used.answers, submittedAt: used.row.submittedAt || now, checkedAt: sentAt, createdAt: now,
        });
      },
    }),
  };
}

/** Someone who is not accepted yet is saved too, and becomes a candidate once they are. */
export async function uploadRecruitment(body) {
  if ((Array.isArray(body.rows) ? body.rows : []).some((row) => (Array.isArray(row?.answers) ? row.answers : []).some((a) => /a{1,2}dha{1,2}r/i.test(String(a?.label))))) {
    throw httpError(400, 'This looks like the membership form. Upload it under Membership applications.');
  }
  const round = roundKey((await getSettings()).round);
  const [{ members, unpaid }, forms] = await Promise.all([loadMembers(), hfind(KINDS.recruitment, 'round', round)]);
  const { problems, students } = readStudents(body, members);
  const ctx = { members, unpaid, forms, round, choices: body.choices, now: new Date().toISOString() };
  const done = await finish(body, problems, students.map((student) => planRecruitment(student, ctx)));
  if (!body.dryRun) touch('forms');
  return done;
}
