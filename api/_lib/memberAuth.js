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

const COOKIE = 'iete_member';
const SESSION_SECONDS = 7 * 24 * 60 * 60; // 7 days
const OTP_TTL_SECONDS = 10 * 60; // 10 minutes
const OTP_MAX_ATTEMPTS = 5;

function sessionSecret() {
  const base =
    process.env.MEMBER_SESSION_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    process.env.ADMIN_PASSWORD ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'cbit-iete-local-member-dev';
  return crypto.createHash('sha256').update(`iete-member-session:${base}`).digest('hex');
}

function sign(payload) {
  return crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

function cookieAttrs(req) {
  const host = String(req.headers.host || '');
  const local = host.startsWith('localhost') || host.startsWith('127.0.0.1');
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

export function formatRollNo(value) {
  return String(value || '').trim().toUpperCase();
}

export function normalizeRollNo(value) {
  return String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function validateEmailOrThrow(email) {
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

function rollLockKey(rollNoNorm) {
  return `student-roll:${rollNoNorm}`;
}

export async function getStudentByEmail(email) {
  const clean = normalizeEmail(email);
  if (!clean) return null;
  return (await hget(KINDS.student, clean)) || null;
}

async function findStudentByRollNorm(rollNoNorm, allStudents = null) {
  if (!rollNoNorm) return null;
  const list = allStudents || (await hgetall(KINDS.student));
  return list.find((s) => normalizeRollNo(s.rollNoNorm || s.rollNo) === rollNoNorm) || null;
}

/** Checks if a roll number is already linked to any email other than `excludeEmail`. */
async function assertRollNoAvailable(rollNoNorm, excludeEmail = '') {
  const exclude = normalizeEmail(excludeEmail);
  const [ownerLock, match] = await Promise.all([
    getJSON(rollLockKey(rollNoNorm)),
    findStudentByRollNorm(rollNoNorm),
  ]);
  const lockedEmail = ownerLock?.email ? normalizeEmail(ownerLock.email) : '';
  const matchEmail = match?.email ? normalizeEmail(match.email) : '';

  if (lockedEmail && lockedEmail !== exclude) {
    throw httpError(409, 'This roll number is already linked to another email address.');
  }
  if (matchEmail && matchEmail !== exclude) {
    throw httpError(409, 'This roll number is already linked to another email address.');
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
  const student =
    allStudents.find(
      (s) =>
        normalizeEmail(s.email) === lower ||
        (rollNorm && normalizeRollNo(s.rollNoNorm || s.rollNo) === rollNorm)
    ) || null;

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
        (String(m.customer?.email || '').trim().toLowerCase() === lower ||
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
    if (planText.includes('tenure') || planText.includes('graduation') || planText.includes('3–4') || planText.includes('3-4') || planText.includes('4 year')) {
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

export async function requestSignupOtp(req, { email: rawEmail, rollNo: rawRoll, name: rawName = '', isCbitStudent = false }) {
  const ip = clientIp(req);
  const ipCount = await incrWithTtl(`member-otp-ip:${ip}`, 10 * 60);
  if (ipCount > 30) throw httpError(429, 'Too many requests right now. Please wait a few minutes.');

  const email = validateEmailOrThrow(rawEmail);
  const { rollNo, rollNoNorm } = validateRollNoOrThrow(rawRoll);
  const name = String(rawName || '').trim().slice(0, 100);

  const existingEmail = await getStudentByEmail(email);
  if (existingEmail) {
    throw httpError(409, 'An account with this email already exists. Please switch to Sign In.');
  }
  await assertRollNoAvailable(rollNoNorm);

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
      name,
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
    console.log(`[TEMP OTP] Signup OTP for ${email} (${rollNo}): ${code} (expires in 10 min)`);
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

  // Re-check uniqueness right before creating the account to prevent duplicates
  const existingEmail = await getStudentByEmail(email);
  if (existingEmail) {
    await del(key);
    throw httpError(409, 'An account with this email already exists. Please switch to Sign In.');
  }
  await assertRollNoAvailable(rec.rollNoNorm);

  const now = new Date().toISOString();
  const studentRec = {
    id: email,
    kind: 'student',
    email,
    rollNo: rec.rollNo,
    rollNoNorm: rec.rollNoNorm,
    name: rec.name || '',
    isCbitStudent: Boolean(rec.isCbitStudent),
    status: 'confirmed',
    createdAt: now,
    updatedAt: now,
  };

  await setJSON(rollLockKey(rec.rollNoNorm), { email, updatedAt: now });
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

  if (existing && oldNorm === rollNoNorm && formatRollNo(existing.rollNo) === rollNo) {
    return { email, rollNo, rollNoNorm };
  }

  await assertRollNoAvailable(rollNoNorm, email);

  const now = new Date().toISOString();
  const nextRec = {
    id: email,
    kind: 'student',
    email,
    rollNo,
    rollNoNorm,
    name: existing?.name || '',
    isCbitStudent: Boolean(existing?.isCbitStudent),
    status: 'confirmed',
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  await setJSON(rollLockKey(rollNoNorm), { email, updatedAt: now });
  await hset(KINDS.student, email, nextRec);

  if (oldNorm && oldNorm !== rollNoNorm) {
    const oldLock = await getJSON(rollLockKey(oldNorm));
    if (oldLock && normalizeEmail(oldLock.email) === email) {
      await del(rollLockKey(oldNorm));
    }
  }

  return { email, rollNo, rollNoNorm };
}

export async function updateStudentCbitStatus(session, isCbitStudent) {
  const email = normalizeEmail(session?.email);
  if (!email) throw httpError(401, 'Please sign in first.');

  const existing = await getStudentByEmail(email);
  const now = new Date().toISOString();
  const nextFlag = Boolean(isCbitStudent);
  const rollNo = existing?.rollNo || formatRollNo(session.rollNo || '');
  const rollNoNorm = normalizeRollNo(existing?.rollNoNorm || rollNo);

  const nextRec = {
    id: email,
    kind: 'student',
    email,
    rollNo,
    rollNoNorm,
    name: existing?.name || '',
    isCbitStudent: nextFlag,
    status: 'confirmed',
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  await hset(KINDS.student, email, nextRec);
  return { email, rollNo, isCbitStudent: nextFlag };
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

  const nextRec = {
    ...(existing || {}),
    id: email,
    kind: 'student',
    email,
    rollNo,
    rollNoNorm,
    isCbitStudent: Boolean(existing?.isCbitStudent),
    status: 'confirmed',
    name: cleanStr(fields.name, 100),
    phone: cleanStr(fields.phone, 20),
    college: cleanStr(fields.college, 140),
    officialEmail,
    branch: cleanStr(fields.branch, 40),
    year: cleanStr(fields.year, 24),
    section: cleanStr(fields.section, 20).toUpperCase(),
    fatherName: cleanStr(fields.fatherName, 100),
    dob: cleanStr(fields.dob, 20),
    address: cleanStr(fields.address, 400),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  await hset(KINDS.student, email, nextRec);
  return nextRec;
}

export async function requestMemberOtp(req, identifier) {
  const ip = clientIp(req);
  const ipCount = await incrWithTtl(`member-otp-ip:${ip}`, 10 * 60);
  if (ipCount > 30) throw httpError(429, 'Too many login requests right now. Please wait a few minutes.');

  const account = await resolveStudentOrLegacyAccount(identifier);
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
      'Your record has no email address attached. Please ask the IETE desk at the ECE Block to update it.'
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
  const account = await resolveStudentOrLegacyAccount(identifier);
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
