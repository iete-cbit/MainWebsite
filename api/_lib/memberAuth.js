/**
 * Passwordless Member Authentication & Validity Helpers.
 *
 * Members sign in with their registered Email, CBIT Roll No., or ISF Member ID
 * and verify ownership with a 6-digit one-time code sent via Brevo.
 * On success, a signed HttpOnly cookie (`iete_member`) keeps them signed in for 7 days.
 */
import crypto from 'node:crypto';
import { getCookie, httpError, clientIp } from './http.js';
import { getJSON, setJSON, del, hget, hset, hgetall, incrWithTtl, getCounter } from './store.js';
import { KINDS } from './records.js';
import { brevoConfigured, sendMemberOtpEmail } from './brevo.js';
import { CBIT_FULL_NAME, CBIT_AISHE_CODE, validateFullCollegeName } from '../../src/utils/collegeValidation.js';
import { STUDY_YEARS, rollMismatch, rollYear, withRoll, yearByRoll, yearNow } from '../../src/utils/studyYear.js';
import { getPublished } from './content.js';
import {
  getCollegeByCode,
  findExactCollegesByName,
  registerCustomCollege,
} from './colleges.js';

const COOKIE = 'iete_member';
const SESSION_SECONDS = 7 * 24 * 60 * 60; // 7 days
const OTP_TTL_SECONDS = 10 * 60; // 10 minutes
const OTP_MAX_ATTEMPTS = 5;

/** A signing key for one purpose, so a token made for one thing never works for another. */
export function secretFor(purpose) {
  const base =
    process.env.MEMBER_SESSION_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    process.env.ADMIN_PASSWORD ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'cbit-iete-local-member-dev';
  return crypto.createHash('sha256').update(`${purpose}:${base}`).digest('hex');
}

function sign(payload) {
  return crypto.createHmac('sha256', secretFor('iete-member-session')).update(payload).digest('base64url');
}

export function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export function cookieAttrs(req) {
  const host = String(req.headers.host || '');
  const local = /^(localhost|127\.0\.0\.1|[a-z0-9-]+\.localhost)(:|$)/.test(host);
  return `Path=/; HttpOnly; SameSite=Strict${local ? '' : '; Secure'}`;
}

export function createMemberCookie(req, { email, rollNo }) {
  const payload = Buffer.from(
    JSON.stringify({
      email: String(email || '').toLowerCase(),
      rollNo: String(rollNo || '').toUpperCase(),
      exp: Date.now() + SESSION_SECONDS * 1000,
    })
  ).toString('base64url');
  return `${COOKIE}=${payload}.${sign(payload)}; Max-Age=${SESSION_SECONDS}; ${cookieAttrs(req)}`;
}

export function clearMemberCookie(req) {
  return `${COOKIE}=; Max-Age=0; ${cookieAttrs(req)}`;
}

export function getMemberSession(req) {
  const token = getCookie(req, COOKIE);
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!safeEqual(sig, sign(payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data?.email || typeof data.exp !== 'number' || data.exp <= Date.now()) return null;
    return { email: String(data.email).toLowerCase(), rollNo: String(data.rollNo || '').toUpperCase() };
  } catch {
    return null;
  }
}

export function requireMember(req) {
  const session = getMemberSession(req);
  if (!session) throw httpError(401, 'Please sign in to view your membership.');
  return session;
}

export function maskEmail(email) {
  const [user = '', domain = ''] = String(email || '').split('@');
  if (!domain) return 'your email';
  const visible = user.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(2, user.length - 2))}@${domain}`;
}

function hashOtp(code, salt) {
  return crypto.createHash('sha256').update(`${salt}:${String(code).trim()}`).digest('hex');
}

function otpStorageKey(email) {
  const h = crypto.createHash('sha256').update(String(email).trim().toLowerCase()).digest('hex').slice(0, 20);
  return `member-otp:${h}`;
}

function isActiveRecord(rec) {
  return rec && (rec.status === 'paid' || rec.status === 'confirmed');
}

export function safeExternalUrl(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

/** One id per mailbox. Gmail ignores dots and +words, so those do not make a new person. */
export function uidOf(email) {
  let [user = '', domain = ''] = normalizeEmail(email).split('@');
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    user = user.split('+')[0].replace(/\./g, '');
    domain = 'gmail.com';
  }
  return crypto.createHash('sha256').update(`${user}@${domain}`).digest('hex').slice(0, 24);
}

/**
 * Every email on a record. Someone who proved they own one of them may see the record.
 * `formEmail` is the Google account of an uploaded Google Form answer, when they typed another email.
 * `otherEmails` are those they signed in with before two records of theirs were put together.
 */
export const emailsOn = ({ customer, leader } = {}) =>
  [customer?.email, customer?.officialEmail, customer?.formEmail, ...(customer?.otherEmails || []), leader?.email].filter(Boolean).map(normalizeEmail);

/** Whoever has this email under Admin → People. */
async function personByEmail(email) {
  if (!String(email || '').includes('@')) return null;
  const id = uidOf(email);
  return (await getPublished()).content.directory.find((p) => p.email && uidOf(p.email) === id) || null;
}

export function formatRollNo(value) {
  return String(value || '').trim().toUpperCase();
}

export function normalizeRollNo(value) {
  return String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function normalizeCollege(value, isCbitStudent = false) {
  if (isCbitStudent) return 'CBIT';
  const s = String(value || '').trim().toUpperCase();
  if (!s) return '';
  if (/\bCBIT\b/.test(s) || s.includes('CHAITANYA BHARATHI')) return 'CBIT';
  return s.replace(/[^A-Z0-9]+/g, ' ').trim();
}

function validateCollegeOrThrow(college, isCbitStudent) {
  if (isCbitStudent) return { college: CBIT_FULL_NAME, collegeNorm: 'CBIT' };
  const raw = String(college || '').trim();
  if (!raw) {
    // Allowed to be blank during Sign Up — immediately collected on the next screen before dashboard.
    return { college: '', collegeNorm: '' };
  }
  const check = validateFullCollegeName(raw);
  if (!check.ok) {
    throw httpError(400, check.error);
  }
  return {
    college: check.value,
    collegeNorm: check.isCbit ? 'CBIT' : normalizeCollege(check.value, false),
  };
}

export function validateEmailOrThrow(email) {
  const clean = normalizeEmail(email);
  if (!clean || clean.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
    throw httpError(400, 'Please enter a valid email address.');
  }
  return clean;
}

function validateRollNoOrThrow(rollNo) {
  const display = formatRollNo(rollNo);
  const norm = normalizeRollNo(rollNo);
  if (!display || display.length > 30 || norm.length < 4 || norm.length > 24 || !/^[A-Z0-9][A-Z0-9\-/.\s]{2,29}$/.test(display)) {
    throw httpError(400, 'Please enter a valid roll number (4–24 letters/digits).');
  }
  return { rollNo: display, rollNoNorm: norm };
}

function rollLockKey(collegeNorm, rollNoNorm) {
  const h = crypto
    .createHash('sha256')
    .update(`${String(collegeNorm || '').toUpperCase()}|${String(rollNoNorm || '').toUpperCase()}`)
    .digest('hex')
    .slice(0, 24);
  return `student-roll:${h}`;
}

export async function getStudentByEmail(email) {
  const clean = normalizeEmail(email);
  if (!clean) return null;
  return (await hget(KINDS.student, clean)) || null;
}

/** The year a student is in today: what their account says, moved up every college year, or else what the roll number says. */
export const accountYear = (student) =>
  STUDY_YEARS[yearNow(student?.year, student?.yearSetAt || student?.createdAt) - 1] || yearByRoll(student?.rollNo);

function studentCollegeNorm(s) {
  if (s?.isCbitStudent || s?.aisheCode === CBIT_AISHE_CODE) return 'CBIT';
  if (s?.aisheCode) return String(s.aisheCode).trim().toUpperCase();
  return normalizeCollege(s?.collegeNorm || s?.college || '', Boolean(s?.isCbitStudent));
}

async function findStudentByCollegeRoll(collegeNorm, rollNoNorm, allStudents = null) {
  if (!rollNoNorm || !collegeNorm) return null;
  const list = allStudents || (await hgetall(KINDS.student));
  return (
    list.find(
      (s) =>
        studentCollegeNorm(s) === collegeNorm &&
        normalizeRollNo(s.rollNoNorm || s.rollNo) === rollNoNorm
    ) || null
  );
}

/** Checks if (college, rollNo) is already linked to any email other than `excludeEmail`. */
async function assertRollNoAvailable(collegeNorm, rollNoNorm, excludeEmail = '') {
  if (!collegeNorm || !rollNoNorm) return;
  const exclude = normalizeEmail(excludeEmail);
  const [ownerLock, match] = await Promise.all([
    getJSON(rollLockKey(collegeNorm, rollNoNorm)),
    findStudentByCollegeRoll(collegeNorm, rollNoNorm),
  ]);
  const lockedEmail = ownerLock?.email ? normalizeEmail(ownerLock.email) : '';
  const matchEmail = match?.email ? normalizeEmail(match.email) : '';

  if (lockedEmail && lockedEmail !== exclude) {
    throw httpError(409, 'This roll number is already registered for this college under another email address.');
  }
  if (matchEmail && matchEmail !== exclude) {
    throw httpError(409, 'This roll number is already registered for this college under another email address.');
  }
}

async function moveRollLock({ email, oldCollegeNorm, oldRollNorm, newCollegeNorm, newRollNorm, now }) {
  if (oldCollegeNorm && oldRollNorm && (oldCollegeNorm !== newCollegeNorm || oldRollNorm !== newRollNorm)) {
    const oldKey = rollLockKey(oldCollegeNorm, oldRollNorm);
    const oldLock = await getJSON(oldKey);
    if (oldLock && normalizeEmail(oldLock.email) === email) {
      await del(oldKey);
    }
  }
  if (newCollegeNorm && newRollNorm) {
    await setJSON(rollLockKey(newCollegeNorm, newRollNorm), {
      email,
      collegeNorm: newCollegeNorm,
      rollNoNorm: newRollNorm,
      updatedAt: now,
    });
  }
}

export async function resolveStudentOrLegacyAccount(identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) {
    return { student: null, memberships: [], fest: [], merch: [], primary: null, email: '', rollNo: '', name: '' };
  }
  const lower = normalizeEmail(raw);
  const rollNorm = normalizeRollNo(raw);

  const allStudents = await hgetall(KINDS.student);
  const byEmail = allStudents.find((s) => normalizeEmail(s.email) === lower) || null;
  let student = byEmail;

  if (!student && rollNorm) {
    const rollMatches = allStudents.filter(
      (s) => normalizeRollNo(s.rollNoNorm || s.rollNo) === rollNorm
    );
    if (rollMatches.length > 1) {
      throw httpError(
        409,
        'Multiple accounts share this roll number across different colleges. Please sign in using your registered email address instead.'
      );
    }
    student = rollMatches[0] || null;
  }

  if (student) {
    return {
      student,
      memberships: [],
      fest: [],
      merch: [],
      primary: student,
      email: normalizeEmail(student.email),
      rollNo: formatRollNo(student.rollNo),
      name: String(student.name || '').trim(),
    };
  }

  const legacy = await findAccountsByIdentifier(raw);
  return { student: null, ...legacy };
}

/** Finds all paid/confirmed membership records matching an email, roll number, or ISF ID. */
export async function findMembershipsByIdentifier(identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) return [];
  const lower = raw.toLowerCase();
  const upper = raw.toUpperCase();
  const all = await hgetall(KINDS.membership);
  return all
    .filter(
      (m) =>
        isActiveRecord(m) &&
        (String(m.customer?.email || '').trim().toLowerCase() === lower ||
          String(m.customer?.rollNo || '').trim().toUpperCase() === upper ||
          String(m.id || '').trim().toUpperCase() === upper)
    )
    .sort((a, b) => String(b.paidAt || b.createdAt).localeCompare(String(a.paidAt || a.createdAt)));
}

function sortNewest(list) {
  return list.sort((a, b) =>
    String(b.paidAt || b.createdAt || '').localeCompare(String(a.paidAt || a.createdAt || ''))
  );
}

/**
 * Finds any active membership, fest registration, or merch order matching
 * an Email, CBIT Roll No., Fest Pass ID, Order ID, or ISF Member ID.
 */
export async function findAccountsByIdentifier(identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) return { memberships: [], fest: [], merch: [], primary: null, email: '', rollNo: '', name: '' };
  const lower = raw.toLowerCase();
  const upper = raw.toUpperCase();
  const rollNorm = normalizeRollNo(raw);

  const [allActive, allMembers, allFest, allMerch] = await Promise.all([
    hgetall(KINDS.activeMember),
    hgetall(KINDS.membership),
    hgetall(KINDS.fest),
    hgetall(KINDS.merch),
  ]);

  const memberships = sortNewest(
    [...allActive, ...allMembers].filter(
      (m) =>
        isActiveRecord(m) &&
        (emailsOn(m).includes(lower) ||
          (rollNorm && normalizeRollNo(m.customer?.rollNo) === rollNorm) ||
          String(m.id || '').trim().toUpperCase() === upper ||
          (m.ieteMemberId && String(m.ieteMemberId).trim().toUpperCase() === upper))
    )
  );

  const fest = sortNewest(
    allFest.filter(
      (f) =>
        isActiveRecord(f) &&
        (String(f.leader?.email || f.customer?.email || '').trim().toLowerCase() === lower ||
          (rollNorm && normalizeRollNo(f.leader?.rollNo || f.customer?.rollNo) === rollNorm) ||
          String(f.id || '').trim().toUpperCase() === upper ||
          (f.isfMemberId && String(f.isfMemberId).trim().toUpperCase() === upper))
    )
  );

  const merch = sortNewest(
    allMerch.filter(
      (o) =>
        isActiveRecord(o) &&
        (String(o.customer?.email || '').trim().toLowerCase() === lower ||
          (rollNorm && normalizeRollNo(o.customer?.rollNo) === rollNorm) ||
          String(o.id || '').trim().toUpperCase() === upper)
    )
  );

  const primary = memberships[0] || fest[0] || merch[0] || null;
  const email = primary
    ? String(primary.customer?.email || primary.leader?.email || '').trim().toLowerCase()
    : '';
  const rollNo = primary
    ? String(primary.customer?.rollNo || primary.leader?.rollNo || '').trim().toUpperCase()
    : '';
  const name = primary
    ? String(primary.customer?.name || primary.leader?.name || '').trim()
    : '';

  return { memberships, fest, merch, primary, email, rollNo, name };
}

/** What is still to pay for a membership (dues.js), or null. It only counts for one that is valid or waits for IETE HQ. */
export function dueOf(rec) {
  if (!rec?.due || !['paid', 'confirmed'].includes(rec.status) || rec.hqStatus === 'rejected') return null;
  return rec.hqStatus === 'accepted' && computeMembershipValidity(rec).isExpired ? null : rec.due;
}

/** Calculates start date, expiry date, duration label, and days left for a membership record. */
export function computeMembershipValidity(rec, planObj) {
  const takenIso = rec.acceptedAt || rec.activatedAt || rec.paidAt || rec.createdAt || new Date().toISOString();
  const takenDate = new Date(takenIso);
  const validStart = Number.isNaN(takenDate.getTime()) ? new Date() : takenDate;

  let expiresDate;
  if (rec.expiresAt && !Number.isNaN(new Date(rec.expiresAt).getTime())) {
    expiresDate = new Date(rec.expiresAt);
  } else {
    const planText = `${rec.planId || ''} ${rec.planName || ''} ${planObj?.duration || ''}`.toLowerCase();
    let years = 1;
    if (planText.includes('2nd')) years = 3;
    else if (planText.includes('3rd')) years = 2;
    else if (planText.includes('4th')) years = 1;
    else if (planText.includes('tenure') || planText.includes('graduation') || planText.includes('3–4') || planText.includes('3-4') || planText.includes('4 year')) {
      const yearStr = String(rec.customer?.year || '').toLowerCase();
      if (yearStr.includes('1st')) years = 4;
      else if (yearStr.includes('2nd')) years = 3;
      else if (yearStr.includes('3rd')) years = 2;
      else if (yearStr.includes('4th')) years = 1;
      else years = 4;
    }
    expiresDate = new Date(validStart);
    expiresDate.setFullYear(expiresDate.getFullYear() + years);
  }

  const now = Date.now();
  const msDay = 24 * 60 * 60 * 1000;
  const totalDays = Math.max(1, Math.round((expiresDate.getTime() - validStart.getTime()) / msDay));
  const daysRemaining = Math.ceil((expiresDate.getTime() - now) / msDay);
  const isExpired = daysRemaining <= 0;
  const expiringSoon = !isExpired && daysRemaining <= 30;
  const elapsedPct = Math.min(100, Math.max(0, Math.round(((now - validStart.getTime()) / (expiresDate.getTime() - validStart.getTime())) * 100)));

  return {
    takenAt: validStart.toISOString(),
    expiresAt: expiresDate.toISOString(),
    durationLabel: planObj?.duration || (totalDays > 400 ? `${Math.round(totalDays / 365)} Years` : '1 Year'),
    totalDays,
    daysRemaining: Math.max(0, daysRemaining),
    elapsedPct,
    isExpired,
    expiringSoon,
    validityStatus: isExpired ? 'expired' : expiringSoon ? 'expiring' : 'active',
  };
}

export async function requestSignupOtp(req, { email: rawEmail, rollNo: rawRoll, college: rawCollege = '', name: rawName = '', year: rawYear = '', isCbitStudent = false }) {
  const ip = clientIp(req);
  const ipCount = await incrWithTtl(`member-otp-ip:${ip}`, 10 * 60);
  if (ipCount > 30) throw httpError(429, 'Too many requests right now. Please wait a few minutes.');

  const email = validateEmailOrThrow(rawEmail);
  const { rollNo, rollNoNorm } = validateRollNoOrThrow(rawRoll);
  const { college, collegeNorm } = validateCollegeOrThrow(rawCollege, Boolean(isCbitStudent));
  const name = String(rawName || '').trim().slice(0, 100);
  if (!name || name.length < 2) {
    throw httpError(400, 'Please enter your full name.');
  }
  const yearClean = String(rawYear || '').trim();
  const year = STUDY_YEARS.includes(yearClean) ? yearClean : yearByRoll(rollNo);

  const existingEmail = await getStudentByEmail(email);
  if (existingEmail) {
    throw httpError(409, 'An account with this email already exists. Please switch to Sign In.');
  }
  await assertRollNoAvailable(collegeNorm, rollNoNorm);

  const key = otpStorageKey(email);
  const cooldownKey = `member-otp-cd:${key}`;
  if ((await getCounter(cooldownKey)) >= 1) {
    throw httpError(429, 'A verification code was just sent. Please wait 60 seconds before requesting another.');
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(12).toString('hex');
  const codeHash = hashOtp(code, salt);
  const expiresAt = Date.now() + OTP_TTL_SECONDS * 1000;

  await setJSON(
    key,
    {
      purpose: 'signup',
      email,
      rollNo,
      rollNoNorm,
      college,
      collegeNorm,
      name,
      year,
      isCbitStudent: Boolean(isCbitStudent),
      salt,
      codeHash,
      expiresAt,
      attempts: 0,
    },
    OTP_TTL_SECONDS
  );
  await incrWithTtl(cooldownKey, 60);

  if (brevoConfigured()) {
    await sendMemberOtpEmail({ to: email, name, code, expiresMinutes: 10 });
  } else {
    console.log(`[TEMP OTP] Signup OTP for ${email} (${college} / ${rollNo}): ${code} (expires in 10 min)`);
  }

  return {
    ok: true,
    sentTo: maskEmail(email),
    devMode: !brevoConfigured(),
  };
}

export async function verifySignupOtp(req, { email: rawEmail, code }) {
  const email = validateEmailOrThrow(rawEmail);
  const key = otpStorageKey(email);
  const rec = await getJSON(key);

  if (!rec || rec.purpose !== 'signup' || !rec.codeHash || !rec.salt || !rec.expiresAt || rec.expiresAt <= Date.now()) {
    throw httpError(400, 'Verification code has expired or is invalid. Please request a new code.');
  }

  const attempts = Number(rec.attempts || 0);
  if (attempts >= OTP_MAX_ATTEMPTS) {
    await del(key);
    throw httpError(429, 'Too many incorrect codes. Please request a new code.');
  }

  if (!safeEqual(hashOtp(code, rec.salt), rec.codeHash)) {
    const nextAttempts = attempts + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await del(key);
      throw httpError(429, 'Too many incorrect codes. Please request a new code.');
    }
    const remainingTtl = Math.max(1, Math.ceil((rec.expiresAt - Date.now()) / 1000));
    await setJSON(key, { ...rec, attempts: nextAttempts }, remainingTtl);
    throw httpError(400, `Incorrect code (${OTP_MAX_ATTEMPTS - nextAttempts} attempts left).`);
  }

  const collegeNorm = rec.collegeNorm || normalizeCollege(rec.college, Boolean(rec.isCbitStudent));
  // Re-check uniqueness right before creating the account to prevent duplicates within the same college
  const existingEmail = await getStudentByEmail(email);
  if (existingEmail) {
    await del(key);
    throw httpError(409, 'An account with this email already exists. Please switch to Sign In.');
  }
  if (collegeNorm) {
    await assertRollNoAvailable(collegeNorm, rec.rollNoNorm);
  }

  const now = new Date().toISOString();
  const isCbit = Boolean(rec.isCbitStudent);
  const studentRec = {
    id: email,
    kind: 'student',
    email,
    rollNo: rec.rollNo,
    rollNoNorm: rec.rollNoNorm,
    college: isCbit ? CBIT_FULL_NAME : String(rec.college || '').toUpperCase(),
    collegeNorm: isCbit ? 'CBIT' : collegeNorm,
    aisheCode: isCbit ? CBIT_AISHE_CODE : '',
    collegeState: isCbit ? 'Telangana' : '',
    collegeDistrict: isCbit ? 'Ranga Reddy' : '',
    collegeVerified: isCbit,
    name: rec.name || '',
    year: rec.year || '',
    yearSetAt: now,
    isCbitStudent: isCbit,
    status: 'confirmed',
    createdAt: now,
    updatedAt: now,
  };

  await moveRollLock({
    email,
    oldCollegeNorm: '',
    oldRollNorm: '',
    newCollegeNorm: collegeNorm,
    newRollNorm: rec.rollNoNorm,
    now,
  });
  await hset(KINDS.student, email, studentRec);
  await del(key);

  return { email, rollNo: rec.rollNo };
}

export async function updateStudentRollNo(session, newRollRaw) {
  const email = normalizeEmail(session?.email);
  if (!email) throw httpError(401, 'Please sign in first.');

  const { rollNo, rollNoNorm } = validateRollNoOrThrow(newRollRaw);
  const existing = await getStudentByEmail(email);
  const oldNorm = normalizeRollNo(existing?.rollNoNorm || existing?.rollNo || session.rollNo || '');
  const collegeNorm = studentCollegeNorm(existing);

  if (existing && oldNorm === rollNoNorm && formatRollNo(existing.rollNo) === rollNo) {
    return { email, rollNo, rollNoNorm, year: accountYear(existing) };
  }

  await assertRollNoAvailable(collegeNorm, rollNoNorm, email);

  const now = new Date().toISOString();
  // At CBIT the year follows a roll number with another joining year
  const isOther = existing?.isCbitStudent && rollYear(existing.rollNo) !== rollYear(rollNo);
  const year = (isOther && yearByRoll(rollNo)) || withRoll({ rollNo: existing?.rollNo, year: accountYear(existing) }, rollNo).year;
  const nextRec = {
    ...(existing || {}),
    id: email,
    kind: 'student',
    email,
    rollNo,
    rollNoNorm,
    college: existing?.college || (existing?.isCbitStudent ? CBIT_FULL_NAME : ''),
    collegeNorm,
    name: existing?.name || '',
    year,
    yearSetAt: now,
    isCbitStudent: Boolean(existing?.isCbitStudent),
    status: 'confirmed',
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  await moveRollLock({
    email,
    oldCollegeNorm: collegeNorm,
    oldRollNorm: oldNorm,
    newCollegeNorm: collegeNorm,
    newRollNorm: rollNoNorm,
    now,
  });
  await hset(KINDS.student, email, nextRec);

  return { email, rollNo, rollNoNorm, year };
}

const ACCOUNT_DETAILS = ['name', 'phone', 'branch', 'section', 'officialEmail', 'fatherName', 'dob', 'address'];

/**
 * An admin corrected a student's details. Corrects the same mistake in the account with this email, and
 * leaves alone what the student wrote differently there. Returns what the admin should know, or ''.
 */
export async function correctAccount(email, before, changes) {
  const student = await getStudentByEmail(email);
  if (!student) return '';
  const now = new Date().toISOString();
  const next = { ...student };
  const sameMistake = (own, old) => !own || normalizeEmail(own) === normalizeEmail(old);
  for (const key of ACCOUNT_DETAILS) {
    if (changes[key] !== undefined && sameMistake(student[key], before[key])) next[key] = changes[key];
  }
  if (changes.year && sameMistake(accountYear(student), before.year)) Object.assign(next, { year: changes.year, yearSetAt: now });

  let note = '';
  const [oldRoll, newRoll] = [normalizeRollNo(student.rollNo), normalizeRollNo(changes.rollNo)];
  if (newRoll && newRoll !== oldRoll && sameMistake(oldRoll, normalizeRollNo(before.rollNo))) {
    const college = studentCollegeNorm(student);
    try {
      await assertRollNoAvailable(college, newRoll, student.email);
      await moveRollLock({ email: student.email, oldCollegeNorm: college, oldRollNorm: oldRoll, newCollegeNorm: college, newRollNorm: newRoll, now });
      Object.assign(next, { rollNo: formatRollNo(changes.rollNo), rollNoNorm: newRoll });
    } catch (err) {
      if (err.status !== 409) throw err;
      note = 'Another student account already uses this roll number, so their own account keeps the old one.';
    }
  }
  if (JSON.stringify(next) !== JSON.stringify(student)) await hset(KINDS.student, student.email, { ...next, updatedAt: now });
  return note;
}

/** A CBIT student cannot choose a year their roll number does not agree with. One an admin set stays. */
function refuseWrongYear(student, year, isCbit = student?.isCbitStudent) {
  if (!isCbit || !year || year === accountYear(student) || !rollYear(student?.rollNo)) return;
  const wrong = rollMismatch({ rollNo: student.rollNo, year });
  if (wrong) throw httpError(400, wrong);
}

/** Changes only the year of study, for the forms that notice it is wrong. */
export async function updateStudentYear(session, year) {
  if (!STUDY_YEARS.includes(year)) throw httpError(400, 'Choose your year of study.');
  const existing = await getStudentByEmail(session?.email);
  if (!existing) throw httpError(404, 'Please sign up first.');
  refuseWrongYear(existing, year);
  const now = new Date().toISOString();
  await hset(KINDS.student, existing.email, { ...existing, year, yearSetAt: now, updatedAt: now });
  return { year };
}

export async function updateStudentCbitStatus(session, isCbitStudent) {
  const email = normalizeEmail(session?.email);
  if (!email) throw httpError(401, 'Please sign in first.');

  const existing = await getStudentByEmail(email);
  const now = new Date().toISOString();
  const nextFlag = Boolean(isCbitStudent);
  const rollNo = existing?.rollNo || formatRollNo(session.rollNo || '');
  const rollNoNorm = normalizeRollNo(existing?.rollNoNorm || rollNo);
  const oldCollegeNorm = studentCollegeNorm(existing);

  const nextCollege = nextFlag
    ? CBIT_FULL_NAME
    : oldCollegeNorm === 'CBIT'
    ? ''
    : existing?.college || '';
  const nextAisheCode = nextFlag
    ? CBIT_AISHE_CODE
    : oldCollegeNorm === 'CBIT'
    ? ''
    : existing?.aisheCode || '';
  const nextState = nextFlag
    ? 'Telangana'
    : oldCollegeNorm === 'CBIT'
    ? ''
    : existing?.collegeState || '';
  const nextDistrict = nextFlag
    ? 'Ranga Reddy'
    : oldCollegeNorm === 'CBIT'
    ? ''
    : existing?.collegeDistrict || '';
  const nextVerified = nextFlag
    ? true
    : oldCollegeNorm === 'CBIT'
    ? false
    : Boolean(existing?.collegeVerified);
  const nextCollegeNorm = nextFlag
    ? 'CBIT'
    : nextAisheCode
    ? String(nextAisheCode).toUpperCase()
    : normalizeCollege(nextCollege, false);

  if (nextCollegeNorm && rollNoNorm) {
    await assertRollNoAvailable(nextCollegeNorm, rollNoNorm, email);
  }

  const nextRec = {
    ...(existing || {}),
    id: email,
    kind: 'student',
    email,
    rollNo,
    rollNoNorm,
    college: nextCollege,
    collegeNorm: nextCollegeNorm,
    aisheCode: nextAisheCode,
    collegeState: nextState,
    collegeDistrict: nextDistrict,
    collegeVerified: nextVerified,
    name: existing?.name || '',
    isCbitStudent: nextFlag,
    status: 'confirmed',
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  await moveRollLock({
    email,
    oldCollegeNorm,
    oldRollNorm: rollNoNorm,
    newCollegeNorm: nextCollegeNorm,
    newRollNorm: rollNoNorm,
    now,
  });
  await hset(KINDS.student, email, nextRec);
  return {
    email,
    rollNo,
    isCbitStudent: nextFlag,
    college: nextCollege,
    aisheCode: nextAisheCode,
    collegeState: nextState,
    collegeDistrict: nextDistrict,
    collegeVerified: nextVerified,
  };
}

export async function updateStudentCollege(session, input) {
  const email = normalizeEmail(session?.email);
  if (!email) throw httpError(401, 'Please sign in first.');

  const payload = typeof input === 'string' ? { college: input } : input || {};
  const requestedCode = String(payload.aisheCode || '').trim().toUpperCase();
  const rawCollege = String(payload.college || '').trim();
  const isCustom = Boolean(payload.isCustom);

  let selected = null;
  if (requestedCode) {
    selected = await getCollegeByCode(requestedCode);
    if (!selected) {
      throw httpError(400, 'Selected college was not found. Please pick it again from the search list.');
    }
  } else {
    const check = validateFullCollegeName(rawCollege);
    if (!check.ok) {
      throw httpError(400, check.error);
    }
    if (!isCustom) {
      const exactMatches = findExactCollegesByName(check.value);
      if (exactMatches.length === 1) {
        selected = exactMatches[0];
      } else if (exactMatches.length > 1) {
        const locs = exactMatches
          .slice(0, 3)
          .map((m) => [m.district, m.state].filter(Boolean).join(', '))
          .join(' / ');
        throw httpError(
          400,
          `Multiple campuses share this exact name (${locs}). Please select your exact campus from the dropdown list.`
        );
      }
    }
    if (!selected) {
      selected = await registerCustomCollege(check.value, { createdBy: email });
    }
  }

  const existing = await getStudentByEmail(email);
  const now = new Date().toISOString();
  const rollNo = existing?.rollNo || formatRollNo(session.rollNo || '');
  const rollNoNorm = normalizeRollNo(existing?.rollNoNorm || rollNo);
  const oldCollegeNorm = studentCollegeNorm(existing);

  const nextCollege = String(selected.name || '').toUpperCase();
  const nextAisheCode = String(selected.aisheCode || '').toUpperCase();
  const nextIsCbit = nextAisheCode === CBIT_AISHE_CODE;
  const nextCollegeNorm = nextIsCbit ? 'CBIT' : nextAisheCode || normalizeCollege(nextCollege, false);

  if (nextCollegeNorm && rollNoNorm) {
    await assertRollNoAvailable(nextCollegeNorm, rollNoNorm, email);
  }

  const nextRec = {
    ...(existing || {}),
    id: email,
    kind: 'student',
    email,
    rollNo,
    rollNoNorm,
    college: nextCollege,
    collegeNorm: nextCollegeNorm,
    aisheCode: nextAisheCode,
    collegeState: selected.state || '',
    collegeDistrict: selected.district || '',
    collegeVerified: Boolean(selected.verified),
    isCbitStudent: nextIsCbit,
    collegeConfirmedAt: now,
    name: existing?.name || '',
    status: 'confirmed',
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  await moveRollLock({
    email,
    oldCollegeNorm,
    oldRollNorm: rollNoNorm,
    newCollegeNorm: nextCollegeNorm,
    newRollNorm: rollNoNorm,
    now,
  });
  await hset(KINDS.student, email, nextRec);

  return {
    email,
    rollNo,
    college: nextCollege,
    aisheCode: nextAisheCode,
    collegeState: selected.state || '',
    collegeDistrict: selected.district || '',
    collegeVerified: Boolean(selected.verified),
    collegeNorm: nextCollegeNorm,
    isCbitStudent: nextIsCbit,
  };
}

export async function updateStudentProfile(session, fields = {}) {
  const email = normalizeEmail(session?.email);
  if (!email) throw httpError(401, 'Please sign in first.');

  const existing = await getStudentByEmail(email);
  const now = new Date().toISOString();
  const rollNo = existing?.rollNo || formatRollNo(session.rollNo || '');
  const rollNoNorm = normalizeRollNo(existing?.rollNoNorm || rollNo);
  const cleanStr = (v, max = 120) => String(v ?? '').trim().slice(0, max);

  const officialEmail = cleanStr(fields.officialEmail, 120).toLowerCase();
  if (officialEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(officialEmail)) {
    throw httpError(400, 'Please enter a valid official email address.');
  }

  let isCbit = Boolean(existing?.isCbitStudent);
  const oldCollegeNorm = studentCollegeNorm(existing);
  const rawCollege = cleanStr(fields.college, 140);
  const rawAisheCode = cleanStr(fields.aisheCode, 30).toUpperCase();
  const isCustomCollege = Boolean(fields.isCustomCollege);

  let nextCollege = isCbit ? CBIT_FULL_NAME : existing?.college || '';
  let nextAisheCode = isCbit ? CBIT_AISHE_CODE : existing?.aisheCode || '';
  let nextState = isCbit ? 'Telangana' : existing?.collegeState || '';
  let nextDistrict = isCbit ? 'Ranga Reddy' : existing?.collegeDistrict || '';
  let nextVerified = isCbit ? true : Boolean(existing?.collegeVerified);

  if (rawAisheCode && rawAisheCode !== existing?.aisheCode) {
    const found = await getCollegeByCode(rawAisheCode);
    if (!found) {
      throw httpError(400, 'Selected college was not found. Please pick it again from the search list.');
    }
    nextCollege = String(found.name || '').toUpperCase();
    nextAisheCode = String(found.aisheCode || '').toUpperCase();
    nextState = found.state || '';
    nextDistrict = found.district || '';
    nextVerified = Boolean(found.verified);
    isCbit = nextAisheCode === CBIT_AISHE_CODE;
  } else if (rawCollege && rawCollege.toUpperCase() !== String(existing?.college || '').toUpperCase()) {
    const check = validateFullCollegeName(rawCollege);
    if (!check.ok) throw httpError(400, check.error);

    let resolved = null;
    if (!isCustomCollege) {
      const exact = findExactCollegesByName(check.value);
      if (exact.length === 1) resolved = exact[0];
      else if (exact.length > 1) {
        throw httpError(400, 'Multiple campuses share this exact name. Please select your exact campus from the dropdown list.');
      }
    }
    if (!resolved) {
      resolved = await registerCustomCollege(check.value, { createdBy: email });
    }
    nextCollege = String(resolved.name || '').toUpperCase();
    nextAisheCode = String(resolved.aisheCode || '').toUpperCase();
    nextState = resolved.state || '';
    nextDistrict = resolved.district || '';
    nextVerified = Boolean(resolved.verified);
    isCbit = nextAisheCode === CBIT_AISHE_CODE;
  }

  refuseWrongYear(existing, cleanStr(fields.year, 24), isCbit);

  const nextCollegeNorm = isCbit
    ? 'CBIT'
    : nextAisheCode || normalizeCollege(nextCollege, false);

  if (nextCollegeNorm && nextCollegeNorm !== oldCollegeNorm && rollNoNorm) {
    await assertRollNoAvailable(nextCollegeNorm, rollNoNorm, email);
  }

  const nextRec = {
    ...(existing || {}),
    id: email,
    kind: 'student',
    email,
    rollNo,
    rollNoNorm,
    isCbitStudent: isCbit,
    status: 'confirmed',
    name: cleanStr(fields.name, 100),
    phone: cleanStr(fields.phone, 20),
    college: nextCollege,
    collegeNorm: nextCollegeNorm,
    aisheCode: nextAisheCode,
    collegeState: nextState,
    collegeDistrict: nextDistrict,
    collegeVerified: nextVerified,
    officialEmail,
    branch: cleanStr(fields.branch, 40),
    year: cleanStr(fields.year, 24),
    yearSetAt: now,
    section: cleanStr(fields.section, 20).toUpperCase(),
    fatherName: cleanStr(fields.fatherName, 100),
    dob: cleanStr(fields.dob, 20),
    address: cleanStr(fields.address, 400),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  if (nextCollegeNorm !== oldCollegeNorm) {
    await moveRollLock({
      email,
      oldCollegeNorm,
      oldRollNorm: rollNoNorm,
      newCollegeNorm: nextCollegeNorm,
      newRollNorm: rollNoNorm,
      now,
    });
  }
  await hset(KINDS.student, email, nextRec);
  return nextRec;
}

/** Who is signing in: a student, or someone from Admin → People, who needs no student account. */
async function resolveSignIn(identifier) {
  const account = await resolveStudentOrLegacyAccount(identifier);
  if (account.primary) return account;
  const person = await personByEmail(identifier);
  return person ? { ...account, primary: person, email: normalizeEmail(person.email), name: person.name } : account;
}

export async function requestMemberOtp(req, identifier) {
  const ip = clientIp(req);
  const ipCount = await incrWithTtl(`member-otp-ip:${ip}`, 10 * 60);
  if (ipCount > 30) throw httpError(429, 'Too many login requests right now. Please wait a few minutes.');

  const account = await resolveSignIn(identifier);
  if (!account.primary) {
    throw httpError(
      404,
      'No account, membership, or event registration found for that Email or Roll Number. Please sign up first.'
    );
  }

  const { email, rollNo, name } = account;
  if (!email) {
    throw httpError(
      400,
      'Your record has no email address attached. Please ask the IETE desk to update it.'
    );
  }

  const key = otpStorageKey(email);
  const cooldownKey = `member-otp-cd:${key}`;
  if ((await getCounter(cooldownKey)) >= 1) {
    throw httpError(429, 'A login code was just sent. Please wait 60 seconds before requesting another.');
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(12).toString('hex');
  const codeHash = hashOtp(code, salt);
  const expiresAt = Date.now() + OTP_TTL_SECONDS * 1000;

  await setJSON(
    key,
    {
      purpose: 'signin',
      email,
      rollNo,
      name,
      salt,
      codeHash,
      expiresAt,
      attempts: 0,
    },
    OTP_TTL_SECONDS
  );
  await incrWithTtl(cooldownKey, 60);

  if (brevoConfigured()) {
    await sendMemberOtpEmail({ to: email, name, code, expiresMinutes: 10 });
  } else {
    // Temporary fallback until BREVO_API_KEY is configured in Render Environment Variables.
    console.log(`[TEMP OTP] Student/Member login OTP for ${email}: ${code} (expires in 10 min)`);
  }

  return {
    ok: true,
    sentTo: maskEmail(email),
    devMode: !brevoConfigured(),
  };
}

export async function verifyMemberOtp(req, identifier, code) {
  const account = await resolveSignIn(identifier);
  if (!account.primary || !account.email) {
    throw httpError(400, 'Login code has expired or is invalid. Please request a new code.');
  }

  const email = account.email;
  const key = otpStorageKey(email);
  const rec = await getJSON(key);

  if (!rec || !rec.codeHash || !rec.salt || !rec.expiresAt || rec.expiresAt <= Date.now()) {
    throw httpError(400, 'Login code has expired or is invalid. Please request a new code.');
  }

  const attempts = Number(rec.attempts || 0);
  if (attempts >= OTP_MAX_ATTEMPTS) {
    await del(key);
    throw httpError(429, 'Too many incorrect codes. Please request a new code.');
  }

  if (!safeEqual(hashOtp(code, rec.salt), rec.codeHash)) {
    const nextAttempts = attempts + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await del(key);
      throw httpError(429, 'Too many incorrect codes. Please request a new code.');
    }
    const remainingTtl = Math.max(1, Math.ceil((rec.expiresAt - Date.now()) / 1000));
    await setJSON(key, { ...rec, attempts: nextAttempts }, remainingTtl);
    throw httpError(400, `Incorrect code (${OTP_MAX_ATTEMPTS - nextAttempts} attempts left).`);
  }

  await del(key);
  return { email: rec.email, rollNo: rec.rollNo };
}

/**
 * Single source of truth for whether a verified student email currently holds an
 * HQ-accepted, non-expired IETE-ISF membership.
 * Pending (`applied` or `in_process`), `rejected`, and expired records never return `active: true`.
 */
export async function getActiveMembershipStatus(email, planMap = null) {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) return { active: false, state: 'none', membership: null };

  const [allActive, allMembers] = await Promise.all([
    hgetall(KINDS.activeMember),
    hgetall(KINDS.membership),
  ]);

  const isPaid = (s) => s === 'paid' || s === 'confirmed';
  const isMine = (rec) => emailsOn(rec).includes(cleanEmail);

  const owed = [...allMembers, ...allActive].find((m) => dueOf(m) && isMine(m));
  if (owed) return { active: false, state: 'dues', membership: owed, validity: null };

  const acceptedRecords = [
    ...allActive.filter((m) => isPaid(m?.status) && isMine(m)),
    ...allMembers.filter((m) => isPaid(m?.status) && m?.hqStatus === 'accepted' && isMine(m)),
  ].sort((a, b) =>
    String(b.acceptedAt || b.activatedAt || b.paidAt || b.createdAt || '').localeCompare(
      String(a.acceptedAt || a.activatedAt || a.paidAt || a.createdAt || '')
    )
  );

  for (const rec of acceptedRecords) {
    const planObj = planMap ? planMap.get(rec.planId) : null;
    const validity = computeMembershipValidity(rec, planObj);
    if (!validity.isExpired) {
      return { active: true, state: 'active', membership: rec, validity };
    }
  }

  if (acceptedRecords.length > 0) {
    const latest = acceptedRecords[0];
    const planObj = planMap ? planMap.get(latest.planId) : null;
    return {
      active: false,
      state: 'expired',
      membership: latest,
      validity: computeMembershipValidity(latest, planObj),
    };
  }

  const paidApps = allMembers
    .filter((m) => isPaid(m?.status) && isMine(m))
    .sort((a, b) => String(b.paidAt || b.createdAt || '').localeCompare(String(a.paidAt || a.createdAt || '')));

  if (paidApps.some((m) => m.hqStatus !== 'rejected')) {
    return { active: false, state: 'pending_hq', membership: paidApps[0], validity: null };
  }
  if (paidApps.some((m) => m.hqStatus === 'rejected')) {
    return { active: false, state: 'rejected', membership: paidApps[0], validity: null };
  }

  return { active: false, state: 'none', membership: null, validity: null };
}
