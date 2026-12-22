/**
 * POST /api/pitch-upload
 *
 * Uploads a single document or image attached to a project pitch / wing join request.
 * Strictly requires a logged-in student session (401 otherwise).
 * Returns an HMAC-signed `token` bound to that student's email so `/api/submit`
 * can verify file ownership and nobody can spoof or hijack attachments.
 */
import path from 'node:path';
import { route, sendJson, readBody, httpError, clean, clientIp } from './_lib/http.js';
import { incrWithTtl } from './_lib/store.js';
import { getMemberSession, getStudentByEmail, getActiveMembershipStatus } from './_lib/memberAuth.js';
import { getPublished } from './_lib/content.js';
import { uploadPitchFile, signPitchToken } from './_lib/gdrive.js';

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB per attachment

const EXT_TO_MIME = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

const ALLOWED_MIMES = new Set(Object.values(EXT_TO_MIME));

function matchesMagic(buf, mimeType) {
  if (buf.length < 4) return mimeType === 'text/plain';
  if (mimeType === 'application/pdf') return buf.subarray(0, 4).toString('ascii') === '%PDF';
  if (mimeType === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mimeType === 'image/png') {
    return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    // OOXML (.docx / .pptx) files are ZIP archives starting with PK\x03\x04
    return buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05);
  }
  if (mimeType === 'application/msword' || mimeType === 'application/vnd.ms-powerpoint') {
    // Legacy OLE Compound File Binary Format
    return buf.length >= 8 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
  }
  if (mimeType === 'text/plain') {
    return !buf.subarray(0, Math.min(buf.length, 4096)).includes(0x00);
  }
  return false;
}

export default route(async (req, res) => {
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed.');

  const session = getMemberSession(req);
  if (!session) {
    throw httpError(401, 'Please sign in first to attach files.');
  }
  const student = await getStudentByEmail(session.email);

  const ip = clientIp(req);
  const ipCount = await incrWithTtl(`pitch-upload-ip:${ip}`, 10 * 60);
  if (ipCount > 60) {
    throw httpError(429, 'Too many uploads right now. Please wait a few minutes.');
  }
  const userCount = await incrWithTtl(`pitch-upload-u:${session.email}`, 10 * 60);
  if (userCount > 30) {
    throw httpError(429, 'Upload limit reached for now. Please wait a few minutes.');
  }

  const body = await readBody(req);
  if (!student?.isCbitStudent) {
    throw httpError(403, 'Joining a wing or pitching a project is available only to active CBIT IETE members.');
  }
  const { content } = await getPublished();
  const planMap = new Map((content.membershipPlans || []).map((p) => [p.id, p]));
  const status = await getActiveMembershipStatus(session.email, planMap);
  if (!status.active) {
    throw httpError(403, 'An active IETE membership is required to attach files.');
  }

  const rawName = clean(body.fileName, 120);
  const ext = path.extname(rawName).replace('.', '').toLowerCase();
  const dataUrl = String(body.dataUrl || '');
  const m = /^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) {
    throw httpError(400, 'Could not read the uploaded file.');
  }

  // Some browsers send empty/generic MIME for .docx/.pptx/.ppt, so fall back to verified extension
  let mimeType = m[1].toLowerCase().trim();
  if ((!ALLOWED_MIMES.has(mimeType) || mimeType === 'application/octet-stream') && EXT_TO_MIME[ext]) {
    mimeType = EXT_TO_MIME[ext];
  }
  if (!ALLOWED_MIMES.has(mimeType)) {
    throw httpError(400, 'Supported formats: PDF, DOC, DOCX, PPT, PPTX, TXT, PNG, JPG, or WebP.');
  }

  const bytes = Buffer.from(m[2], 'base64');
  if (!bytes.length || bytes.length > MAX_BYTES) {
    throw httpError(400, 'Each file must be smaller than 8 MB.');
  }
  if (!matchesMagic(bytes, mimeType)) {
    throw httpError(400, 'The file content does not match its type. Please check and try again.');
  }

  const safeExt = ext && EXT_TO_MIME[ext] ? ext : Object.keys(EXT_TO_MIME).find((k) => EXT_TO_MIME[k] === mimeType) || 'bin';
  const uploaded = await uploadPitchFile({
    rollNo: student?.rollNo || session.rollNo || 'STUDENT',
    studentName: student?.name || session.email.split('@')[0] || 'Student',
    originalName: rawName || `attachment.${safeExt}`,
    mimeType,
    bytes,
    ext: safeExt,
  });

  const token = signPitchToken({
    ownerEmail: session.email,
    ...uploaded,
  });

  return sendJson(res, 200, {
    ok: true,
    token,
    fileName: uploaded.fileName,
    mimeType: uploaded.mimeType,
    size: uploaded.size,
    storage: uploaded.storage,
  });
});
