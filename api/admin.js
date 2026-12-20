/**
 * /api/admin?action=...
 *   GET  session          – { authed, storage, payments }
 *   POST login            – { password }
 *   POST logout
 *   GET  records&kind=    – all records of one kind, newest first
 *   POST update           – { kind, id, patch }
 *   POST recheck          – { kind, id }  ask Razorpay whether a pending order was paid
 *   POST delete           – { kind, id }  (messages, profile requests and unpaid records only)
 *   POST add-member       – record a member who paid offline
 *   POST approve-profile  – { id } add a requested profile to the live directory
 */
import { route, sendJson, readBody, httpError, getQuery, clean, makeId } from './_lib/http.js';
import {
  isAdmin,
  requireAdmin,
  checkPassword,
  changeAdminPassword,
  requestPasswordReset,
  confirmPasswordReset,
  passwordSourceInfo,
  createSessionCookie,
  clearSessionCookie,
} from './_lib/auth.js';
import { storageMode, mediaMode, hgetall, hdel, getJSON, setJSON } from './_lib/store.js';
import { collectionFor, getRecord, saveRecord, markPaid } from './_lib/records.js';
import { sendRecordConfirmationEmails } from './_lib/brevo.js';
import { paymentMode, webhookConfigured, findCapturedPayment } from './_lib/razorpay.js';
import { CONTENT_KEY, getPublished, mergeWithDefaults } from './_lib/content.js';

const PATCHABLE = {
  merch: { fulfilment: ['to_collect', 'collected'], adminNote: 'text' },
  membership: {
    cardIssued: 'bool',
    adminNote: 'text',
    certificateIssued: 'bool',
    certificateTitle: 'text',
    certificateUrl: 'url',
  },
  fest: {
    checkedIn: 'bool',
    adminNote: 'text',
    slot: 'text',
    whatsappLink: 'url',
    specialNotes: 'text',
    certificateIssued: 'bool',
    certificateTitle: 'text',
    certificateUrl: 'url',
  },
  message: { status: ['new', 'handled'], adminNote: 'text' },
  profile: { status: ['pending', 'rejected'], adminNote: 'text' },
};

function cleanUrl(value) {
  const s = clean(value, 400);
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    // fall through
  }
  throw httpError(400, 'Enter a valid https:// or http:// link.');
}

function applyPatch(rec, patch = {}) {
  const rules = PATCHABLE[rec.kind] || {};
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'status' && value === 'cancelled' && rec.status === 'pending') {
      rec.status = 'cancelled';
      continue;
    }
    const rule = rules[key];
    if (!rule) throw httpError(400, `Cannot change ${key}.`);
    if (rule === 'text') rec[key] = clean(value, 500);
    else if (rule === 'url') rec[key] = cleanUrl(value);
    else if (rule === 'bool') rec[key] = Boolean(value);
    else if (Array.isArray(rule) && rule.includes(value)) rec[key] = value;
    else throw httpError(400, `Invalid value for ${key}.`);
  }
  return rec;
}

function initialsOf(name) {
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'CI'
  );
}

export default route(async (req, res) => {
  const { action, kind, limit } = getQuery(req);

  if (action === 'session' && req.method === 'GET') {
    const authed = await isAdmin(req);
    const passwordInfo = authed ? await passwordSourceInfo() : null;
    return sendJson(res, 200, {
      authed,
      storage: storageMode(),
      media: mediaMode(),
      payments: paymentMode(),
      webhook: webhookConfigured(),
      passwordSource: passwordInfo?.source || null,
      passwordUpdatedAt: passwordInfo?.updatedAt || null,
    });
  }

  if (action === 'login' && req.method === 'POST') {
    const { password } = await readBody(req);
    const ok = await checkPassword(req, password);
    if (!ok) throw httpError(401, 'Incorrect admin password.');
    const cookie = await createSessionCookie(req);
    return sendJson(res, 200, { authed: true }, { 'Set-Cookie': cookie });
  }

  if (action === 'logout' && req.method === 'POST') {
    return sendJson(res, 200, { authed: false }, { 'Set-Cookie': clearSessionCookie(req) });
  }

  if (action === 'request-reset' && req.method === 'POST') {
    const result = await requestPasswordReset(req);
    return sendJson(res, 200, result);
  }

  if (action === 'reset-password' && req.method === 'POST') {
    const { code, newPassword } = await readBody(req);
    const { pwVer, updatedAt } = await confirmPasswordReset(req, code, newPassword);
    const cookie = await createSessionCookie(req, pwVer);
    return sendJson(
      res,
      200,
      { ok: true, authed: true, passwordUpdatedAt: updatedAt },
      { 'Set-Cookie': cookie }
    );
  }

  await requireAdmin(req);

  if (action === 'records' && req.method === 'GET') {
    const parsedLimit = Number(limit);
    const list = await hgetall(
      collectionFor(kind),
      Number.isFinite(parsedLimit) && parsedLimit > 0 ? { limit: parsedLimit } : undefined
    );
    list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return sendJson(res, 200, { records: list });
  }

  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');
  const body = await readBody(req);

  if (action === 'change-password') {
    const { currentPassword, newPassword } = body;
    const { pwVer, updatedAt } = await changeAdminPassword(req, currentPassword, newPassword);
    const cookie = await createSessionCookie(req, pwVer);
    return sendJson(
      res,
      200,
      { ok: true, passwordSource: 'custom', passwordUpdatedAt: updatedAt },
      { 'Set-Cookie': cookie }
    );
  }

  if (action === 'update') {
    const rec = await getRecord(body.kind, body.id);
    applyPatch(rec, body.patch);
    return sendJson(res, 200, { record: await saveRecord(rec) });
  }

  if (action === 'recheck') {
    const rec = await getRecord(body.kind, body.id);
    if (rec.status !== 'pending') return sendJson(res, 200, { record: rec });
    if (!rec.razorpayOrderId || paymentMode() !== 'live') {
      throw httpError(400, 'This order was not created through Razorpay, so there is nothing to re-check.');
    }
    const payment = await findCapturedPayment(rec.razorpayOrderId);
    if (!payment) return sendJson(res, 200, { record: rec, message: 'Razorpay shows no successful payment yet.' });
    return sendJson(res, 200, { record: await markPaid(rec, { paymentId: payment.id, mode: 'live' }) });
  }

  if (action === 'delete') {
    const rec = await getRecord(body.kind, body.id);
    const deletable =
      rec.kind === 'message' || rec.kind === 'profile' || ['pending', 'cancelled'].includes(rec.status);
    if (!deletable) throw httpError(400, 'Paid records cannot be deleted. Add a note instead.');
    await hdel(collectionFor(rec.kind), rec.id);
    return sendJson(res, 200, { ok: true });
  }

  if (action === 'add-member') {
    const { content } = await getPublished();
    const plan = content.membershipPlans.find((p) => p.id === body.planId);
    const customer = {
      name: clean(body.name, 80),
      rollNo: clean(body.rollNo, 30),
      email: clean(body.email, 120),
      phone: clean(body.phone, 20),
      branch: clean(body.branch, 30),
      year: clean(body.year, 20),
      wing: '',
      tshirtSize: '',
    };
    if (!customer.name || !customer.rollNo) throw httpError(400, 'Name and Roll No. are required.');
    const now = new Date().toISOString();
    const rec = {
      id: makeId('CBIT-ISF'),
      kind: 'membership',
      status: 'confirmed',
      paymentId: 'OFFLINE',
      paymentMode: 'offline',
      customer,
      planId: plan?.id || '',
      planName: plan?.name || 'Offline membership',
      amount: Number(body.amount) || 0,
      adminNote: clean(body.note, 500),
      createdAt: now,
      paidAt: now,
    };
    const saved = await saveRecord(rec);
    await sendRecordConfirmationEmails(saved);
    return sendJson(res, 200, { record: saved });
  }

  if (action === 'approve-profile') {
    const rec = await getRecord('profile', body.id);
    if (rec.status === 'approved') throw httpError(400, 'Already approved.');
    const person = {
      id: `person-${rec.id.toLowerCase()}`,
      name: rec.name,
      roleType: rec.roleType,
      title: rec.title,
      batch: rec.batch,
      org: 'CBIT IETE Network',
      wing: rec.wing || 'VLSI & Silicon',
      initials: initialsOf(rec.name),
      avatarColor: 'from-iete-600 to-iete-950',
      availability: 'Open to DM',
      topics: rec.topics
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      bio: rec.bio,
      linkedin: rec.linkedin || 'https://www.linkedin.com/',
      instagram: rec.instagram || 'https://www.instagram.com/',
      github: 'https://github.com/',
      email: rec.email || 'cbitietestudentforum@gmail.com',
    };
    const stored = await getJSON(CONTENT_KEY);
    const content = mergeWithDefaults(stored?.content);
    content.directory = [person, ...content.directory.filter((p) => p.id !== person.id)];
    const updatedAt = new Date().toISOString();
    await setJSON(CONTENT_KEY, { content, updatedAt });
    rec.status = 'approved';
    await saveRecord(rec);
    return sendJson(res, 200, { record: rec, person, updatedAt });
  }

  throw httpError(400, 'Unknown admin action.');
});
