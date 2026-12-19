/**
 * Admin authentication.
 *
 * - Initial/bootstrap password lives on the server (ADMIN_PASSWORD env var, never VITE_*).
 * - When an admin changes the password from /admin, it is saved as a salted scrypt hash
 *   in the database (key `auth:admin_password`). Neither Vercel nor Supabase can read it back.
 * - Changing the password bumps `pwVer`, automatically logging out all other devices.
 * - Successful login sets a signed, HttpOnly cookie.
 */
import crypto from 'node:crypto';
import { getCookie, httpError, clientIp } from './http.js';
import { incrWithTtl, del, getCounter, getJSON, setJSON, StorageNotConfiguredError } from './store.js';

const COOKIE = 'iete_admin';
const PW_KEY = 'auth:admin_password';
const SESSION_SECONDS = 12 * 60 * 60; // 12 hours
const MAX_FAILED_ATTEMPTS = 8;
const LOCKOUT_SECONDS = 15 * 60;
const MIN_PASSWORD_LENGTH = 8;

// Local development only: lets `npm run dev` work without any .env file.
const LOCAL_DEV_PASSWORD = 'cbit-iete-2026';

export function adminPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  if (!process.env.VERCEL && !process.env.RENDER) return LOCAL_DEV_PASSWORD;
  return '';
}

function secret() {
  const base = process.env.ADMIN_SESSION_SECRET || adminPassword();
  return crypto.createHash('sha256').update(`iete-session:${base}`).digest('hex');
}

function sign(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function hashScrypt(password, salt) {
  return crypto.scryptSync(String(password || ''), salt, 64).toString('hex');
}

function cookieAttrs(req) {
  const host = String(req.headers.host || '');
  const local = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  return `Path=/; HttpOnly; SameSite=Strict${local ? '' : '; Secure'}`;
}

async function getStoredPasswordRecord() {
  try {
    const rec = await getJSON(PW_KEY);
    return rec && rec.hash && rec.salt ? rec : null;
  } catch (err) {
    if (err instanceof StorageNotConfiguredError) return null;
    throw err;
  }
}

export async function passwordSourceInfo() {
  const stored = await getStoredPasswordRecord();
  return {
    source: stored ? 'custom' : 'env',
    updatedAt: stored?.updatedAt || null,
  };
}

async function activePasswordVersion() {
  const stored = await getStoredPasswordRecord();
  return stored?.pwVer || 'env';
}

export async function createSessionCookie(req, pwVerOverride) {
  const pwVer = pwVerOverride || (await activePasswordVersion());
  const payload = Buffer.from(
    JSON.stringify({ exp: Date.now() + SESSION_SECONDS * 1000, v: pwVer })
  ).toString('base64url');
  const token = `${payload}.${sign(payload)}`;
  return `${COOKIE}=${token}; Max-Age=${SESSION_SECONDS}; ${cookieAttrs(req)}`;
}

export function clearSessionCookie(req) {
  return `${COOKIE}=; Max-Age=0; ${cookieAttrs(req)}`;
}

function hasAnyPasswordConfigured(stored) {
  return Boolean(stored || adminPassword() || process.env.ADMIN_SESSION_SECRET);
}

export async function isAdmin(req) {
  const token = getCookie(req, COOKIE);
  if (!token || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  if (!adminPassword() && !process.env.ADMIN_SESSION_SECRET) return false;
  if (!safeEqual(sig, sign(payload))) return false;
  try {
    const { exp, v } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof exp !== 'number' || exp <= Date.now()) return false;
    const stored = await getStoredPasswordRecord();
    if (!hasAnyPasswordConfigured(stored)) return false;
    const currentVer = stored?.pwVer || 'env';
    return (v || 'env') === currentVer;
  } catch {
    return false;
  }
}

export async function requireAdmin(req) {
  if (!(await isAdmin(req))) throw httpError(401, 'Admin login required.');
}

async function verifyPasswordValue(password, stored) {
  if (stored) {
    const candidateHash = hashScrypt(password, stored.salt);
    return safeEqual(candidateHash, stored.hash);
  }
  const expected = adminPassword();
  if (!expected) {
    throw httpError(
      503,
      'ADMIN_PASSWORD is not set. Add it in Render (or Vercel) Environment Variables, then redeploy.'
    );
  }
  return safeEqual(
    crypto.createHash('sha256').update(String(password || '')).digest('hex'),
    crypto.createHash('sha256').update(expected).digest('hex')
  );
}

/** Checks a login attempt, with a per-IP lockout after repeated failures. */
export async function checkPassword(req, password) {
  const stored = await getStoredPasswordRecord();
  if (!stored && !adminPassword()) {
    throw httpError(
      503,
      'ADMIN_PASSWORD is not set. Add it in Render (or Vercel) Environment Variables, then redeploy.'
    );
  }
  const key = `login-fail:${clientIp(req)}`;
  if ((await getCounter(key)) >= MAX_FAILED_ATTEMPTS) {
    throw httpError(429, 'Too many wrong attempts. Try again in 15 minutes.');
  }
  const ok = await verifyPasswordValue(password, stored);
  if (ok) {
    await del(key);
    return true;
  }
  const fails = await incrWithTtl(key, LOCKOUT_SECONDS);
  if (fails >= MAX_FAILED_ATTEMPTS) {
    throw httpError(429, 'Too many wrong attempts. Try again in 15 minutes.');
  }
  return false;
}

/** Changes the admin password to a new salted scrypt hash and invalidates old sessions. */
export async function changeAdminPassword(req, currentPassword, newPassword) {
  const stored = await getStoredPasswordRecord();
  const key = `pw-change-fail:${clientIp(req)}`;
  if ((await getCounter(key)) >= MAX_FAILED_ATTEMPTS) {
    throw httpError(429, 'Too many wrong attempts. Try again in 15 minutes.');
  }

  const ok = await verifyPasswordValue(currentPassword, stored);
  if (!ok) {
    await incrWithTtl(key, LOCKOUT_SECONDS);
    throw httpError(400, 'Current password is incorrect.');
  }

  const next = String(newPassword || '');
  if (next.length < MIN_PASSWORD_LENGTH) {
    throw httpError(400, `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
  }
  if (next.length > 128) {
    throw httpError(400, 'New password must be 128 characters or fewer.');
  }
  if (next === String(currentPassword || '')) {
    throw httpError(400, 'New password must be different from your current password.');
  }

  await del(key);
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashScrypt(next, salt);
  const pwVer = crypto.randomBytes(8).toString('hex');
  const updatedAt = new Date().toISOString();

  await setJSON(PW_KEY, { algo: 'scrypt', salt, hash, pwVer, updatedAt });
  return { pwVer, updatedAt };
}
