/**
 * Private Google Drive REST API v3 helper (zero extra dependencies).
 *
 * Uses OAuth 2.0 Refresh Token so uploads go directly into the club's own
 * Google Drive (`cbitietestudentforum@gmail.com` — 15 GB free quota).
 * (Service Accounts have 0 GB storage quota on personal @gmail.com drives.)
 *
 * Env vars:
 *   GOOGLE_DRIVE_CLIENT_ID
 *   GOOGLE_DRIVE_CLIENT_SECRET
 *   GOOGLE_DRIVE_REFRESH_TOKEN
 *   GOOGLE_DRIVE_FOLDER_ID   – parent folder ID in Google Drive (e.g. "IETE Membership KYC")
 *
 * Local dev fallback: if Drive env vars are not set and we are NOT running in
 * production (Vercel/Render), files are stored privately inside `.data/kyc/`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { httpError } from './http.js';

const clientId = () => String(process.env.GOOGLE_DRIVE_CLIENT_ID || '').trim();
const clientSecret = () => String(process.env.GOOGLE_DRIVE_CLIENT_SECRET || '').trim();
const refreshToken = () => String(process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '').trim();
const rootFolderId = () => String(process.env.GOOGLE_DRIVE_FOLDER_ID || '').trim();

export function gdriveConfigured() {
  return Boolean(clientId() && clientSecret() && refreshToken() && rootFolderId());
}

export function isProdEnv() {
  return Boolean(process.env.VERCEL || process.env.RENDER || process.env.NODE_ENV === 'production');
}

const LOCAL_KYC_DIR = path.join(process.cwd(), '.data', 'kyc');
const LOCAL_PITCH_DIR = path.join(process.cwd(), '.data', 'pitches');

function tokenSecret() {
  const base =
    process.env.KYC_TOKEN_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    process.env.ADMIN_PASSWORD ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'cbit-iete-local-kyc-dev';
  return crypto.createHash('sha256').update(`iete-kyc-token:${base}`).digest('hex');
}

export function maskAadhar(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 4) return '';
  return `XXXX XXXX ${digits.slice(-4)}`;
}

export function formatAadhar(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length !== 12) return '';
  return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 12)}`;
}

/** Signs an opaque upload receipt so /api/create-order can verify Drive file ownership. */
export function signKycToken(payload) {
  const data = Buffer.from(
    JSON.stringify({
      ...payload,
      exp: Date.now() + 2 * 60 * 60 * 1000, // 2 hours to finish checkout
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', tokenSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyKycToken(token, expectedSlot = '') {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', tokenSecret()).update(data).digest('base64url');
  const ab = Buffer.from(sig);
  const bb = Buffer.from(expectedSig);
  if (ab.length !== bb.length || !crypto.timingSafeEqual(ab, bb)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed?.fileId || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) return null;
    if (expectedSlot && parsed.slot !== expectedSlot) return null;
    return {
      slot: parsed.slot,
      storage: parsed.storage || 'gdrive',
      fileId: String(parsed.fileId),
      fileName: String(parsed.fileName || ''),
      mimeType: String(parsed.mimeType || 'image/jpeg'),
      webViewLink: String(parsed.webViewLink || ''),
      folderId: String(parsed.folderId || ''),
    };
  } catch {
    return null;
  }
}

/* ---------------- OAuth Access Token Cache ---------------- */

let cachedAccessToken = '';
let cachedExpiresAt = 0;

async function getAccessToken() {
  if (cachedAccessToken && Date.now() < cachedExpiresAt - 60_000) {
    return cachedAccessToken;
  }
  const body = new URLSearchParams({
    client_id: clientId(),
    client_secret: clientSecret(),
    refresh_token: refreshToken(),
    grant_type: 'refresh_token',
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw httpError(
      502,
      `Google Drive auth failed: ${data.error_description || data.error || res.status}. Check GOOGLE_DRIVE_* keys in Render.`
    );
  }
  cachedAccessToken = data.access_token;
  cachedExpiresAt = Date.now() + (Number(data.expires_in) || 3500) * 1000;
  return cachedAccessToken;
}

function escapeDriveQuery(val) {
  return String(val || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function sanitizeFileSegment(val, fallback = 'student') {
  const s = String(val || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return s || fallback;
}

/** Finds or creates a private student subfolder inside GOOGLE_DRIVE_FOLDER_ID. */
export async function getOrCreateStudentFolder(rollNo, studentName) {
  const accessToken = await getAccessToken();
  const safeRoll = sanitizeFileSegment(rollNo, 'ROLL').toUpperCase();
  const safeName = sanitizeFileSegment(studentName, 'Student');
  const folderName = `${safeRoll}_${safeName}`;
  const parentId = rootFolderId();

  const q = `name='${escapeDriveQuery(folderName)}' and '${escapeDriveQuery(parentId)}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (listRes.ok) {
    const listData = await listRes.json().catch(() => ({}));
    if (listData?.files?.[0]?.id) return listData.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId],
    }),
  });
  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !created.id) {
    throw httpError(
      502,
      `Could not create student folder in Google Drive: ${created.error?.message || createRes.status}`
    );
  }
  return created.id;
}

const MAX_PHOTO_BYTES = 3 * 1024 * 1024; // photos are made smaller in the browser, to about 150-250 KB

function matchesMagicBytes(buf, mimeType) {
  if (buf.length < 12) return false;
  if (mimeType === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mimeType === 'image/png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
}

/** A photo sent by the browser as a data URL: { mimeType, bytes }. Refuses anything that is not a photo. */
export function photoFrom(dataUrl) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!match) throw httpError(400, 'Only JPEG, PNG, or WebP images are supported.');
  const mimeType = match[1];
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) throw httpError(400, 'Image must be smaller than 3 MB.');
  if (!matchesMagicBytes(bytes, mimeType)) throw httpError(400, 'The uploaded file is not a valid image.');
  return { mimeType, bytes };
}

/** Uploads a private image file directly to Google Drive (or `.data/kyc/` in local dev). */
export async function uploadKycFile({ slot, rollNo, studentName, mimeType, bytes }) {
  const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  const ext = extMap[mimeType] || 'jpg';
  const safeRoll = sanitizeFileSegment(rollNo, 'ROLL').toUpperCase();
  const slotLabel =
    slot === 'passport' ? 'passport' : slot === 'aadhaarFront' ? 'aadhaar_front' : 'aadhaar_back';
  const fileName = `${safeRoll}_${slotLabel}.${ext}`;

  if (!gdriveConfigured()) {
    if (isProdEnv()) {
      throw httpError(
        503,
        'Google Drive photo storage is not configured yet. Please add GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REFRESH_TOKEN, and GOOGLE_DRIVE_FOLDER_ID in Render.'
      );
    }
    fs.mkdirSync(LOCAL_KYC_DIR, { recursive: true });
    const fileId = `local_${crypto.randomBytes(8).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(LOCAL_KYC_DIR, fileId), bytes);
    return {
      storage: 'local',
      fileId,
      fileName,
      mimeType,
      webViewLink: '',
      folderId: '',
    };
  }

  const accessToken = await getAccessToken();
  const folderId = await getOrCreateStudentFolder(rollNo, studentName);

  const boundary = `iete_${crypto.randomBytes(12).toString('hex')}`;
  const metadata = JSON.stringify({
    name: fileName,
    parents: [folderId],
    mimeType,
  });

  const head = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    'utf8'
  );
  const tail = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const body = Buffer.concat([head, bytes, tail]);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    throw httpError(
      502,
      `Google Drive upload failed: ${data.error?.message || res.status}`
    );
  }

  return {
    storage: 'gdrive',
    fileId: data.id,
    fileName: data.name || fileName,
    mimeType: data.mimeType || mimeType,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
    folderId,
  };
}

/** Downloads raw bytes of a private KYC file (used strictly by admin-only proxy). */
export async function downloadKycFile(meta) {
  if (!meta?.fileId) throw httpError(404, 'Photo not found.');

  if (meta.storage === 'local') {
    const safeName = path.basename(meta.fileId);
    const filePath = path.join(LOCAL_KYC_DIR, safeName);
    if (!fs.existsSync(filePath)) throw httpError(404, 'Local photo file not found.');
    return {
      bytes: fs.readFileSync(filePath),
      mimeType: meta.mimeType || 'image/jpeg',
    };
  }

  if (!gdriveConfigured()) {
    throw httpError(503, 'Google Drive is not configured on this server.');
  }

  const accessToken = await getAccessToken();
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(meta.fileId)}?alt=media`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    throw httpError(res.status === 404 ? 404 : 502, 'Could not fetch photo from Google Drive.');
  }
  const ab = await res.arrayBuffer();
  return {
    bytes: Buffer.from(ab),
    mimeType: res.headers.get('content-type') || meta.mimeType || 'image/jpeg',
  };
}

/** Permanently deletes a private KYC file from Google Drive (or `.data/kyc/` locally). */
export async function deleteKycFile(meta) {
  if (!meta?.fileId) return false;

  if (meta.storage === 'local') {
    const safeName = path.basename(meta.fileId);
    const filePath = path.join(LOCAL_KYC_DIR, safeName);
    if (fs.existsSync(filePath)) fs.rmSync(filePath, { force: true });
    return true;
  }

  if (!gdriveConfigured()) return false;
  const accessToken = await getAccessToken();
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(meta.fileId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return res.ok || res.status === 404;
}

/* ---------------- Project Pitch Document Storage ---------------- */

function pitchTokenSecret() {
  const base =
    process.env.PITCH_TOKEN_SECRET ||
    process.env.KYC_TOKEN_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    process.env.ADMIN_PASSWORD ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'cbit-iete-local-pitch-dev';
  return crypto.createHash('sha256').update(`iete-pitch-token:${base}`).digest('hex');
}

export function signPitchToken({ ownerEmail, ...payload }) {
  const data = Buffer.from(
    JSON.stringify({
      ...payload,
      purpose: 'pitch',
      ownerEmail: String(ownerEmail || '').trim().toLowerCase(),
      exp: Date.now() + 3 * 60 * 60 * 1000, // 3 hours to finish writing the pitch
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', pitchTokenSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyPitchToken(token, expectedOwnerEmail = '') {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', pitchTokenSecret()).update(data).digest('base64url');
  const ab = Buffer.from(sig);
  const bb = Buffer.from(expectedSig);
  if (ab.length !== bb.length || !crypto.timingSafeEqual(ab, bb)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (
      parsed?.purpose !== 'pitch' ||
      !parsed?.fileId ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    if (
      expectedOwnerEmail &&
      String(parsed.ownerEmail || '').toLowerCase() !== String(expectedOwnerEmail).trim().toLowerCase()
    ) {
      return null;
    }
    return {
      storage: parsed.storage || 'gdrive',
      fileId: String(parsed.fileId),
      fileName: String(parsed.fileName || 'document'),
      mimeType: String(parsed.mimeType || 'application/octet-stream'),
      size: Number(parsed.size || 0),
      webViewLink: String(parsed.webViewLink || ''),
      folderId: String(parsed.folderId || ''),
    };
  } catch {
    return null;
  }
}

async function getOrCreateChildFolder(parentId, folderName) {
  const accessToken = await getAccessToken();
  const q = `name='${escapeDriveQuery(folderName)}' and '${escapeDriveQuery(parentId)}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (listRes.ok) {
    const listData = await listRes.json().catch(() => ({}));
    if (listData?.files?.[0]?.id) return listData.files[0].id;
  }
  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId],
    }),
  });
  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !created.id) {
    throw httpError(502, `Could not create pitch folder in Drive: ${created.error?.message || createRes.status}`);
  }
  return created.id;
}

function sanitizeDisplayFileName(rawName, fallbackExt = 'bin') {
  const base = path.basename(String(rawName || 'attachment')).replace(/[\r\n"\\/:*?<>|]+/g, '_').trim();
  const cleaned = base.replace(/\s+/g, ' ').slice(0, 96);
  return cleaned || `attachment.${fallbackExt}`;
}

/** Uploads a student project-pitch attachment privately to Drive (or `.data/pitches/` locally). */
export async function uploadPitchFile({ rollNo, studentName, originalName, mimeType, bytes, ext }) {
  const safeRoll = sanitizeFileSegment(rollNo, 'STUDENT').toUpperCase();
  const safeName = sanitizeFileSegment(studentName, 'Student');
  const displayName = sanitizeDisplayFileName(originalName, ext);
  const driveName = `${safeRoll}_${Date.now().toString(36)}_${displayName}`;

  if (!gdriveConfigured()) {
    if (isProdEnv()) {
      throw httpError(503, 'Document uploads are not configured yet on the server.');
    }
    fs.mkdirSync(LOCAL_PITCH_DIR, { recursive: true });
    const fileId = `pitch_${crypto.randomBytes(10).toString('hex')}.${ext || 'bin'}`;
    fs.writeFileSync(path.join(LOCAL_PITCH_DIR, fileId), bytes);
    return {
      storage: 'local',
      fileId,
      fileName: displayName,
      mimeType,
      size: bytes.length,
      webViewLink: '',
      folderId: '',
    };
  }

  const accessToken = await getAccessToken();
  const pitchesRoot = await getOrCreateChildFolder(rootFolderId(), 'Project_Pitches');
  const studentFolder = await getOrCreateChildFolder(pitchesRoot, `${safeRoll}_${safeName}`);

  const boundary = `iete_pitch_${crypto.randomBytes(12).toString('hex')}`;
  const metadata = JSON.stringify({
    name: driveName,
    parents: [studentFolder],
    mimeType,
  });
  const head = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    'utf8'
  );
  const tail = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const body = Buffer.concat([head, bytes, tail]);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    throw httpError(502, `Upload failed: ${data.error?.message || res.status}`);
  }

  return {
    storage: 'gdrive',
    fileId: data.id,
    fileName: displayName,
    mimeType: data.mimeType || mimeType,
    size: bytes.length,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
    folderId: studentFolder,
  };
}

export async function downloadPitchFile(meta) {
  if (!meta?.fileId) throw httpError(404, 'Attachment not found.');
  if (meta.storage === 'local') {
    const safeName = path.basename(meta.fileId);
    const filePath = path.join(LOCAL_PITCH_DIR, safeName);
    if (!fs.existsSync(filePath)) throw httpError(404, 'Local attachment not found.');
    return {
      bytes: fs.readFileSync(filePath),
      mimeType: meta.mimeType || 'application/octet-stream',
    };
  }
  return downloadKycFile(meta);
}

export async function deletePitchFile(meta) {
  if (!meta?.fileId) return false;
  if (meta.storage === 'local') {
    const safeName = path.basename(meta.fileId);
    const filePath = path.join(LOCAL_PITCH_DIR, safeName);
    if (fs.existsSync(filePath)) fs.rmSync(filePath, { force: true });
    return true;
  }
  return deleteKycFile(meta);
}
