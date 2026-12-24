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
import { route, sendJson, readBody, httpError, getQuery, clean, isEmail, makeId } from './_lib/http.js';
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
import { collectionFor, getRecord, saveRecord, markPaid, KINDS } from './_lib/records.js';
import { sendRecordConfirmationEmails, sendMembershipDecisionEmail } from './_lib/brevo.js';
import { paymentMode, webhookConfigured, findCapturedPayment } from './_lib/razorpay.js';
import {
  gdriveConfigured,
  isProdEnv,
  downloadKycFile,
  deleteKycFile,
  downloadPitchFile,
  deletePitchFile,
} from './_lib/gdrive.js';
import { CONTENT_KEY, getPublished, mergeWithDefaults } from './_lib/content.js';
import {
  getSettings as getInterviewSettings,
  saveSettings as saveInterviewSettings,
  loadBoard,
  boardView,
  scheduleMany,
  scheduleOne,
  updateRow,
  saveScore,
  removeScore,
  selectTop,
  addManualMember,
  getBoardRow,
  formatSlotIST,
  syncInterviewWithMembership,
} from './_lib/interviews.js';
import { sendInterviewInviteEmail, brevoConfigured } from './_lib/brevo.js';

/** The interview board as the admin screen shows it. */
async function interviewBoard() {
  const settings = await getInterviewSettings();
  const rows = await loadBoard(settings);
  return { settings, candidates: boardView(rows, settings), email: brevoConfigured() };
}

function portalUrl(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const proto = req.headers['x-forwarded-proto'] || (String(host).startsWith('localhost') ? 'http' : 'https');
  return `${String(proto).split(',')[0]}://${String(host).split(',')[0]}/login`;
}

const PATCHABLE = {
  merch: { fulfilment: ['to_collect', 'collected'], adminNote: 'text', contactEmail: 'email' },
  membership: {
    contactEmail: 'email',
    ieteMemberId: 'id60',
    cardIssued: 'bool',
    adminNote: 'text',
    certificateIssued: 'bool',
    certificateTitle: 'text',
    certificateUrl: 'url',
  },
  fest: {
    contactEmail: 'email',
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

/** The student portal shows a record to whoever owns its email, so admins can correct it here. */
function setContactEmail(rec, value) {
  const email = clean(value, 120).toLowerCase();
  if (!isEmail(email)) throw httpError(400, 'Please enter a valid email address.');
  rec.customer = { ...rec.customer, email };
  if (rec.leader) rec.leader = { ...rec.leader, email };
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
    else if (rule === 'id60') rec[key] = clean(value, 60);
    else if (rule === 'url') rec[key] = cleanUrl(value);
    else if (rule === 'email') setContactEmail(rec, value);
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

function normRoll(value) {
  return String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function parseFlexibleDate(value) {
  const s = String(value || '').trim();
  if (!s) return null;
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(s);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    const d = new Date(`${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T12:00:00.000Z`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  // YYYY-MM-DD
  const ymd = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/.exec(s);
  if (ymd) {
    const [, yyyy, mm, dd] = ymd;
    const d = new Date(`${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T12:00:00.000Z`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function computeDefaultExpiry(startIso, planId, planName, yearStr) {
  const d = new Date(startIso || Date.now());
  const planText = `${planId || ''} ${planName || ''}`.toLowerCase();
  let years = 1;
  if (planText.includes('2nd')) years = 3;
  else if (planText.includes('3rd')) years = 2;
  else if (planText.includes('4th')) years = 1;
  else if (
    planText.includes('tenure') ||
    planText.includes('graduation') ||
    planText.includes('3–4') ||
    planText.includes('3-4') ||
    planText.includes('4 year')
  ) {
    const y = String(yearStr || '').toLowerCase();
    if (y.includes('1')) years = 4;
    else if (y.includes('2')) years = 3;
    else if (y.includes('3')) years = 2;
    else if (y.includes('4')) years = 1;
    else years = 4;
  }
  d.setFullYear(d.getFullYear() + years);
  return d.toISOString();
}

function buildActiveMemberRecord(appRec, { acceptedAt, expiresAt, ieteMemberId, source }) {
  // Minimize sensitive PII stored in the active_member copy (keep full KYC in membership application record).
  const { aadharNumber: _omitAadhar, ...safeCustomer } = appRec.customer || {};
  return {
    id: appRec.id,
    kind: 'active_member',
    applicationId: appRec.id,
    ieteMemberId: clean(ieteMemberId ?? appRec.ieteMemberId ?? '', 60),
    status: appRec.status === 'confirmed' ? 'confirmed' : 'paid',
    hqStatus: 'accepted',
    source: source || appRec.source || 'hq_accepted',
    paymentId: appRec.paymentId || '',
    paymentMode: appRec.paymentMode || 'offline',
    planId: appRec.planId || '',
    planName: appRec.planName || 'IETE-ISF Membership',
    amount: Number(appRec.amount || 0),
    customer: safeCustomer,
    cardIssued: Boolean(appRec.cardIssued),
    certificateIssued: Boolean(appRec.certificateIssued),
    certificateTitle: appRec.certificateTitle || '',
    certificateUrl: appRec.certificateUrl || '',
    appliedAt: appRec.appliedAt || appRec.paidAt || appRec.createdAt,
    acceptedAt,
    activatedAt: acceptedAt,
    expiresAt,
    createdAt: acceptedAt,
    updatedAt: new Date().toISOString(),
  };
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
      drive: gdriveConfigured() ? 'gdrive' : isProdEnv() ? 'none' : 'file',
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

  if (action === 'interviews' && req.method === 'GET') {
    return sendJson(res, 200, await interviewBoard());
  }

  if (action === 'kyc-file' && req.method === 'GET') {
    const { id, slot } = getQuery(req);
    if (!['passport', 'aadhaarFront', 'aadhaarBack'].includes(slot)) {
      throw httpError(400, 'Invalid KYC photo slot.');
    }
    const rec = await getRecord('membership', id);
    const meta = rec.kyc?.[slot];
    if (!meta?.fileId) throw httpError(404, 'No photo uploaded for this slot.');
    const { bytes, mimeType } = await downloadKycFile(meta);
    res.statusCode = 200;
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `inline; filename="${meta.fileName || `${slot}.jpg`}"`);
    res.end(bytes);
    return;
  }

  if (action === 'pitch-file' && req.method === 'GET') {
    const { id, fileId } = getQuery(req);
    const rec = await getRecord('message', id);
    const meta = (rec.attachments || []).find((a) => a.fileId === fileId);
    if (!meta) throw httpError(404, 'Attachment not found.');
    const { bytes, mimeType } = await downloadPitchFile(meta);
    const safeName = String(meta.fileName || 'attachment').replace(/[\r\n"\\]+/g, '_');
    const inlineSafe = /^(image\/(jpeg|png|webp)|application\/pdf)$/i.test(mimeType);
    res.statusCode = 200;
    res.setHeader('Content-Type', mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `${inlineSafe ? 'inline' : 'attachment'}; filename="${safeName}"`);
    res.end(bytes);
    return;
  }

  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');
  const body = await readBody(req);

  if (String(action || '').startsWith('interview-')) {
    const settings = await getInterviewSettings();
    const job = action.slice('interview-'.length);
    if (job === 'settings') {
      await saveInterviewSettings(body.settings || {});
    } else if (job === 'schedule') {
      if (Array.isArray(body.ids)) await scheduleMany(settings, body);
      else await scheduleOne(settings, body);
    } else if (job === 'update') {
      await updateRow(settings, body);
    } else if (job === 'score') {
      await saveScore(settings, body);
    } else if (job === 'remove-score') {
      await removeScore(settings, body);
    } else if (job === 'select-top') {
      const out = await selectTop(settings, body.seats);
      return sendJson(res, 200, { ...(await interviewBoard()), ...out });
    } else if (job === 'add-eb') {
      await addManualMember(settings, body);
    } else if (job === 'notify') {
      if (!brevoConfigured()) {
        throw httpError(503, 'Email is not set up on the server (BREVO_API_KEY), so invitations cannot be sent. Tell students their time another way; they can still join from their portal.');
      }
      const rows = Array.isArray(body.ids) && body.ids.length
        ? await Promise.all(body.ids.map((id) => getBoardRow(settings, id)))
        : (await loadBoard(settings)).filter((r) => r.status === 'scheduled' && r.slotAt && !r.notifiedAt);
      let sent = 0;
      for (const row of rows) {
        if (!row.slotAt || row.status !== 'scheduled') continue;
        const ok = await sendInterviewInviteEmail(row, {
          when: formatSlotIST(row.slotAt),
          minutes: row.minutes || settings.minutes,
          round: settings.round,
          portalUrl: portalUrl(req),
        });
        if (ok) {
          delete row.unsaved;
          row.notifiedAt = new Date().toISOString();
          await saveRecord(row);
          sent++;
        }
      }
      return sendJson(res, 200, { ...(await interviewBoard()), sent });
    } else {
      throw httpError(400, 'Unknown interview action.');
    }
    return sendJson(res, 200, await interviewBoard());
  }

  if (action === 'delete-aadhaar') {
    const rec = await getRecord('membership', body.id);
    let deletedCount = 0;
    for (const slot of ['aadhaarFront', 'aadhaarBack']) {
      if (rec.kyc?.[slot]?.fileId) {
        const ok = await deleteKycFile(rec.kyc[slot]);
        if (ok) deletedCount++;
        delete rec.kyc[slot];
      }
    }
    if (rec.customer?.aadharNumber) {
      rec.customer.aadharNumber = '';
    }
    rec.aadhaarPurgedAt = new Date().toISOString();
    const saved = await saveRecord(rec);
    return sendJson(res, 200, { ok: true, deletedCount, record: saved });
  }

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

  if (action === 'checkin-qr') {
    const raw = clean(body.payload, 240);
    if (!raw) throw httpError(400, 'Scan or enter a valid QR pass code.');
    let passId = raw;
    let qrRoll = '';
    const match = /^CBIT-IETE:FEST:([^:]+)(?::(.*))?$/i.exec(raw);
    if (match) {
      passId = match[1].trim();
      qrRoll = String(match[2] || '').trim().toUpperCase();
    }
    const rec = await getRecord('fest', passId);
    const expectedEventId = clean(body.expectedEventId, 80);
    if (expectedEventId && rec.eventId !== expectedEventId) {
      throw httpError(400, `Wrong event: this pass belongs to "${rec.eventName || 'another event'}".`);
    }
    if (rec.status !== 'paid' && rec.status !== 'confirmed') {
      throw httpError(400, `Payment is not confirmed for ${rec.id} (status: ${rec.status || 'pending'}).`);
    }
    const recRoll = String(rec.leader?.rollNo || rec.customer?.rollNo || '').trim().toUpperCase();
    if (qrRoll && recRoll && qrRoll !== recRoll) {
      throw httpError(400, 'QR pass roll number does not match this registration.');
    }
    if (rec.checkedIn) {
      return sendJson(res, 200, {
        ok: true,
        alreadyCheckedIn: true,
        record: rec,
        message: `${rec.leader?.name || rec.teamName || rec.id} already checked in${
          rec.checkedInAt ? ` at ${new Date(rec.checkedInAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''
        }.`,
      });
    }
    rec.checkedIn = true;
    rec.checkedInAt = new Date().toISOString();
    const saved = await saveRecord(rec);
    return sendJson(res, 200, {
      ok: true,
      alreadyCheckedIn: false,
      record: saved,
      message: `${saved.leader?.name || saved.teamName || saved.id} checked in!`,
    });
  }

  if (action === 'update') {
    const rec = await getRecord(body.kind, body.id);
    applyPatch(rec, body.patch);
    const saved = await saveRecord(rec);
    // Keep active_member copy and current-round interview record in sync
    if (saved.kind === 'membership') {
      if (saved.hqStatus === 'accepted') {
        const activeCopy = buildActiveMemberRecord(saved, {
          acceptedAt: saved.acceptedAt || saved.paidAt || saved.createdAt,
          expiresAt: saved.expiresAt || computeDefaultExpiry(saved.acceptedAt || saved.paidAt, saved.planId, saved.planName, saved.customer?.year),
          ieteMemberId: saved.ieteMemberId,
          source: saved.source || 'hq_accepted',
        });
        await saveRecord(activeCopy);
      }
      if (body.patch?.contactEmail !== undefined) {
        await syncInterviewWithMembership(saved.id, { email: saved.customer?.email });
      }
    }
    return sendJson(res, 200, { record: saved });
  }

  if (action === 'accept-member') {
    const rec = await getRecord('membership', body.id);
    if (rec.status !== 'paid' && rec.status !== 'confirmed') {
      throw httpError(400, 'Only paid or confirmed membership applications can be accepted.');
    }
    const acceptedAt = parseFlexibleDate(body.acceptedAt) || new Date().toISOString();
    const expiresAt =
      parseFlexibleDate(body.expiresAt) ||
      computeDefaultExpiry(acceptedAt, rec.planId, rec.planName, rec.customer?.year);
    const ieteMemberId = clean(body.ieteMemberId ?? rec.ieteMemberId ?? '', 60);

    rec.hqStatus = 'accepted';
    rec.acceptedAt = acceptedAt;
    rec.expiresAt = expiresAt;
    rec.ieteMemberId = ieteMemberId;
    rec.rejectedAt = '';
    rec.rejectionReason = '';
    if (!rec.appliedAt) rec.appliedAt = rec.paidAt || rec.createdAt;
    const savedApp = await saveRecord(rec);

    const activeRec = buildActiveMemberRecord(savedApp, {
      acceptedAt,
      expiresAt,
      ieteMemberId,
      source: savedApp.source || 'hq_accepted',
    });
    const savedActive = await saveRecord(activeRec);

    await sendMembershipDecisionEmail(savedApp, {
      decision: 'accepted',
      acceptedAt,
      expiresAt,
      ieteMemberId,
    });
    await syncInterviewWithMembership(savedApp.id, { restored: true });

    return sendJson(res, 200, { record: savedApp, activeRecord: savedActive });
  }

  if (action === 'bulk-accept-members') {
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String).filter(Boolean))] : [];
    if (!ids.length) throw httpError(400, 'Select at least one application to accept.');
    if (ids.length > 200) throw httpError(400, 'Please accept up to 200 applications at a time.');
    const acceptedAt = parseFlexibleDate(body.acceptedAt) || new Date().toISOString();
    const customExpiresAt = parseFlexibleDate(body.expiresAt);
    const sendEmails = body.sendEmails !== false;
    let accepted = 0;
    let skipped = 0;
    for (const id of ids) {
      let rec;
      try {
        rec = await getRecord('membership', id);
      } catch {
        skipped++;
        continue;
      }
      if (rec.status !== 'paid' && rec.status !== 'confirmed') {
        skipped++;
        continue;
      }
      const expiresAt =
        customExpiresAt ||
        computeDefaultExpiry(acceptedAt, rec.planId, rec.planName, rec.customer?.year);
      rec.hqStatus = 'accepted';
      rec.acceptedAt = acceptedAt;
      rec.expiresAt = expiresAt;
      rec.rejectedAt = '';
      rec.rejectionReason = '';
      if (!rec.appliedAt) rec.appliedAt = rec.paidAt || rec.createdAt;
      const savedApp = await saveRecord(rec);
      const activeRec = buildActiveMemberRecord(savedApp, {
        acceptedAt,
        expiresAt,
        ieteMemberId: savedApp.ieteMemberId || '',
        source: savedApp.source || 'hq_accepted',
      });
      await saveRecord(activeRec);
      await syncInterviewWithMembership(savedApp.id, { restored: true });
      if (sendEmails) {
        await sendMembershipDecisionEmail(savedApp, {
          decision: 'accepted',
          acceptedAt,
          expiresAt,
          ieteMemberId: savedApp.ieteMemberId || '',
        }).catch(() => {});
      }
      accepted++;
    }
    return sendJson(res, 200, { ok: true, accepted, skipped });
  }

  if (action === 'bulk-card-issued') {
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String).filter(Boolean))] : [];
    if (!ids.length) throw httpError(400, 'Select at least one member.');
    if (ids.length > 200) throw httpError(400, 'Please update up to 200 members at a time.');
    const issued = Boolean(body.issued);
    let updated = 0;
    for (const id of ids) {
      let rec;
      try {
        rec = await getRecord('membership', id);
      } catch {
        continue;
      }
      rec.cardIssued = issued;
      const saved = await saveRecord(rec);
      if (saved.hqStatus === 'accepted') {
        await saveRecord(
          buildActiveMemberRecord(saved, {
            acceptedAt: saved.acceptedAt || saved.paidAt || saved.createdAt,
            expiresAt: saved.expiresAt || computeDefaultExpiry(saved.acceptedAt || saved.paidAt, saved.planId, saved.planName, saved.customer?.year),
            ieteMemberId: saved.ieteMemberId,
            source: saved.source || 'hq_accepted',
          })
        );
      }
      updated++;
    }
    return sendJson(res, 200, { ok: true, updated });
  }

  if (action === 'reject-member') {
    const rec = await getRecord('membership', body.id);
    const now = new Date().toISOString();
    const reason = clean(body.reason, 300);

    rec.hqStatus = 'rejected';
    rec.rejectedAt = now;
    rec.rejectionReason = reason;
    if (!rec.appliedAt) rec.appliedAt = rec.paidAt || rec.createdAt;
    const savedApp = await saveRecord(rec);

    // If previously accepted by mistake, remove from Active Members dataset AND revoke EB/Vault access
    await hdel(KINDS.activeMember, rec.id).catch(() => {});
    await syncInterviewWithMembership(rec.id, { rejected: true, rejectionReason: reason });

    await sendMembershipDecisionEmail(savedApp, {
      decision: 'rejected',
      reason,
    });

    return sendJson(res, 200, { record: savedApp });
  }

  if (action === 'import-active-members') {
    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (!rows.length) throw httpError(400, 'No rows provided to import.');
    if (rows.length > 300) throw httpError(400, 'Please import in batches of up to 300 rows at a time.');

    const [{ content }, existingApps, existingActive] = await Promise.all([
      getPublished(),
      hgetall(KINDS.membership),
      hgetall(KINDS.activeMember),
    ]);

    const plans = content.membershipPlans || [];
    const byRoll = new Map();
    for (const r of [...existingApps, ...existingActive]) {
      const key = normRoll(r.customer?.rollNo);
      if (key && !byRoll.has(key)) byRoll.set(key, r);
    }

    let imported = 0;
    let updated = 0;
    let skipped = 0;
    const errors = [];
    const now = new Date().toISOString();

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] || {};
      const name = clean(row.name, 80);
      const rollNo = clean(row.rollNo, 30).toUpperCase();
      const rollNorm = normRoll(rollNo);
      if (!name || !rollNorm) {
        skipped++;
        errors.push(`Row ${i + 1}: missing name or roll number`);
        continue;
      }

      const planMatch = plans.find(
        (p) =>
          p.id.toLowerCase() === String(row.planId || row.planName || '').trim().toLowerCase() ||
          p.name.toLowerCase() === String(row.planName || '').trim().toLowerCase()
      );
      const planId = planMatch?.id || clean(row.planId, 80);
      const planName = planMatch?.name || clean(row.planName, 120) || 'IETE-ISF Active Membership';
      const acceptedAt = parseFlexibleDate(row.acceptedAt) || now;
      const expiresAt =
        parseFlexibleDate(row.expiresAt) ||
        computeDefaultExpiry(acceptedAt, planId, planName, row.year);
      const ieteMemberId = clean(row.ieteMemberId, 60);

      const existing = byRoll.get(rollNorm);
      const id = existing?.applicationId || existing?.id || makeId('CBIT-ISF');

      const customer = {
        name,
        rollNo,
        email: clean(row.email || existing?.customer?.email || '', 120).toLowerCase(),
        phone: clean(row.phone || existing?.customer?.phone || '', 20),
        branch: clean(row.branch || existing?.customer?.branch || 'ECE', 30),
        year: clean(row.year || existing?.customer?.year || '', 20),
        wing: clean(row.wing || existing?.customer?.wing || '', 80),
        tshirtSize: clean(row.tshirtSize || existing?.customer?.tshirtSize || '', 10),
      };

      const appRec = {
        ...(existing?.kind === 'membership' ? existing : {}),
        id,
        kind: 'membership',
        status: 'confirmed',
        hqStatus: 'accepted',
        source: 'bulk_import',
        ieteMemberId: ieteMemberId || existing?.ieteMemberId || '',
        paymentId: existing?.paymentId || 'IMPORTED',
        paymentMode: existing?.paymentMode || 'imported',
        customer,
        planId: planId || existing?.planId || '',
        planName,
        amount: row.amount !== undefined && row.amount !== '' ? Number(row.amount) || 0 : Number(existing?.amount || 0),
        cardIssued: row.cardIssued !== undefined ? Boolean(row.cardIssued) : Boolean(existing?.cardIssued ?? true),
        appliedAt: existing?.appliedAt || acceptedAt,
        acceptedAt,
        expiresAt,
        paidAt: existing?.paidAt || acceptedAt,
        createdAt: existing?.createdAt || acceptedAt,
        updatedAt: now,
      };

      const savedApp = await saveRecord(appRec);
      const activeRec = buildActiveMemberRecord(savedApp, {
        acceptedAt,
        expiresAt,
        ieteMemberId: savedApp.ieteMemberId,
        source: 'bulk_import',
      });
      await saveRecord(activeRec);
      byRoll.set(rollNorm, savedApp);

      if (existing) updated++;
      else imported++;
    }

    return sendJson(res, 200, { ok: true, imported, updated, skipped, errors: errors.slice(0, 20) });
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
    if (rec.kind === 'message' && Array.isArray(rec.attachments) && rec.attachments.length > 0) {
      await Promise.allSettled(rec.attachments.map((att) => deletePitchFile(att)));
    }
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
    const isAccepted = body.hqStatus === 'accepted';
    const acceptedAt = isAccepted ? parseFlexibleDate(body.acceptedAt) || now : '';
    const expiresAt = isAccepted
      ? parseFlexibleDate(body.expiresAt) ||
        computeDefaultExpiry(acceptedAt, plan?.id || '', plan?.name || '', customer.year)
      : '';
    const rec = {
      id: makeId('CBIT-ISF'),
      kind: 'membership',
      status: 'confirmed',
      hqStatus: isAccepted ? 'accepted' : 'applied',
      appliedAt: now,
      acceptedAt,
      expiresAt,
      ieteMemberId: clean(body.ieteMemberId, 60),
      source: 'offline',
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
    if (isAccepted) {
      await saveRecord(
        buildActiveMemberRecord(saved, {
          acceptedAt,
          expiresAt,
          ieteMemberId: saved.ieteMemberId,
          source: 'offline',
        })
      );
      await sendMembershipDecisionEmail(saved, {
        decision: 'accepted',
        acceptedAt,
        expiresAt,
        ieteMemberId: saved.ieteMemberId,
      });
    } else {
      await sendRecordConfirmationEmails(saved);
    }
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
