/**
 * POST /api/kyc-upload
 *
 * Uploads a single compressed membership KYC photo (passport, aadhaarFront, or aadhaarBack)
 * privately into the club's Google Drive (`cbitietestudentforum@gmail.com`).
 *
 * Returns an HMAC-signed `token` that `/api/create-order` verifies when submitting
 * the membership application — so nobody can spoof arbitrary Google Drive file IDs.
 *
 * NO public GET endpoint exists here; photos are viewable only inside `/admin`.
 */
import { route, sendJson, readBody, httpError, clean, clientIp } from './_lib/http.js';
import { incrWithTtl } from './_lib/store.js';
import { uploadKycFile, signKycToken } from './_lib/gdrive.js';
import { getPublished } from './_lib/content.js';
import { paymentMode } from './_lib/razorpay.js';
import { getMemberSession, getStudentByEmail } from './_lib/memberAuth.js';

const ALLOWED_SLOTS = new Set(['passport', 'aadhaarFront', 'aadhaarBack']);
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 3 * 1024 * 1024; // 3 MB max per photo (compressed client-side to ~150-250 KB)

function matchesMagicBytes(buf, mimeType) {
  if (buf.length < 12) return false;
  if (mimeType === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

export default route(async (req, res) => {
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed.');

  // Only logged-in CBIT students may upload membership KYC documents.
  const session = getMemberSession(req);
  if (!session) {
    throw httpError(401, 'Please sign in first to apply for membership.');
  }
  const student = await getStudentByEmail(session.email);
  if (!student?.isCbitStudent) {
    throw httpError(403, 'Only CBIT students can take IETE-ISF membership from this website.');
  }

  const ip = clientIp(req);
  const count = await incrWithTtl(`kyc-upload-ip:${ip}`, 10 * 60);
  if (count > 25) {
    throw httpError(429, 'Too many photo uploads right now. Please wait a few minutes.');
  }

  const body = await readBody(req);
  const slot = clean(body.slot, 30);
  if (!ALLOWED_SLOTS.has(slot)) {
    throw httpError(400, 'Invalid photo slot.');
  }

  // Enforce admin's Receive/Stop applications switch and payment availability before storing ID photos.
  const { content } = await getPublished();
  if (content.aboutConfig?.membershipOpen === false) {
    throw httpError(403, 'Membership applications are currently closed.');
  }
  if (paymentMode() === 'disabled') {
    const plan = content.membershipPlans.find((p) => p.id === body.planId);
    if (!plan || Number(plan.price) > 0) {
      throw httpError(503, 'Membership applications are closed until online payments are switched on.');
    }
  }

  const rollNo = clean(body.rollNo, 30);
  const studentName = clean(body.studentName, 80);
  if (!rollNo || !studentName) {
    throw httpError(400, 'Please enter your SSC Name and Roll Number before uploading photos.');
  }

  const dataUrl = String(body.dataUrl || '');
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    throw httpError(400, 'Only JPEG, PNG, or WebP images are supported.');
  }
  const mimeType = match[1];
  if (!ALLOWED_TYPES.has(mimeType)) {
    throw httpError(400, 'Unsupported image type.');
  }

  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_BYTES) {
    throw httpError(400, 'Image must be smaller than 3 MB.');
  }
  if (!matchesMagicBytes(bytes, mimeType)) {
    throw httpError(400, 'The uploaded file is not a valid image.');
  }

  const uploaded = await uploadKycFile({ slot, rollNo, studentName, mimeType, bytes });
  const token = signKycToken({ slot, ...uploaded });

  return sendJson(res, 200, {
    ok: true,
    slot,
    storage: uploaded.storage,
    fileName: uploaded.fileName,
    token,
  });
});
