/**
 * /api/admin?action=...
 *   GET  session          – { authed, storage, payments }
 *   POST login            – { password }
 *   POST logout
 *   GET  records&kind=    – all records of one kind, newest first
 *   POST update           – { kind, id, patch }
 *   POST set-status       – { kind, ids, status } put orders, registrations, applications or requests in any status
 *   POST recheck          – { kind, id }  ask Razorpay whether a pending order was paid
 *   POST delete           – { kind, id } or { kind, ids }, with everything that belongs to them
 *   GET  interview-room   – who is in the interview room now, whose marks are saved, and who waits
 *   POST interview-*      – Executive Board interviews: times, statuses, emails, marks, seats, teams and positions
 *   POST add-member       – record a member who paid offline
 *   POST edit-student     – { id, details, answers } correct anything about a student everywhere
 *   POST replace-photo    – { id, slot, dataUrl } another photo in the place of one the student sent
 *   POST upload-*         – applications and recruitment forms from a spreadsheet, or accepted members
 *   POST merge-members    – { keep, remove } two records of the same student; keep-apart { ids } when they are not
 *   GET  feedback[&event=] – feedback after events: all events, or the answers for one
 *   POST feedback-settings, feedback-ask – when and what is asked, and emails to those who have not answered
 *   GET  meetings         – online meetings of the Core Committee, and who was reminded
 *   POST meeting-*        – save, cancel, share (the link for guests), remind (emails everyone) and
 *                           delivery (what became of the emails)
 *   POST approve-profile  – { id } add a requested profile to the live directory
 */
import { route, sendJson, readBody, httpError, getQuery, clean, cleanUrl, isEmail } from './_lib/http.js';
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
import { deleteRecords } from './_lib/deleteRecords.js';
import { settleByAdmin } from './_lib/dues.js';
import { storageMode, mediaMode, hgetall } from './_lib/store.js';
import { collectionFor, getRecord, saveRecord, markPaid } from './_lib/records.js';
import { paymentMode, webhookConfigured, findCapturedPayment } from './_lib/razorpay.js';
import {
  gdriveConfigured,
  isProdEnv,
  downloadKycFile,
  deleteKycFile,
  downloadPitchFile,
} from './_lib/gdrive.js';
import { correctAnswers } from '../src/utils/dhyuthi.js';
import { eventFacts, findEvent } from '../src/utils/events.js';
import { getRecentContent, saveSections } from './_lib/content.js';
import { uploadApplications, uploadRecruitment } from './_lib/formUploads.js';
import {
  getSettings as getInterviewSettings,
  saveSettings as saveInterviewSettings,
  loadBoard,
  boardView,
  emailTimes,
  updateRow,
  saveEvaluationAsAdmin,
  deleteEvaluation,
  deleteCandidates,
  selectTop,
  addManualMember,
  assignTeams,
  loadPanel,
} from './_lib/interviews.js';
import {
  acceptMembership, activeCopyOf, addMember, changeMany, checkDates, editStudent, isPaid, keepApart, mergeMembers, processMembership, rejectMembership, replacePhoto,
} from './_lib/memberships.js';
import { panelForAdmin, panelLink } from './_lib/panel.js';
import { followTimes, rearrangeAsAdmin, roomForAdmin, scheduleAsAdmin, setStatusAsAdmin, setGuestLink } from './_lib/interviewRoom.js';
import { personIdOf, setStatus } from './_lib/statuses.js';
import { brevoConfigured } from './_lib/brevo.js';
import { askForFeedback, feedbackOf, feedbackOverview, saveFeedbackSettings } from './_lib/feedback.js';
import { cancelMeeting, checkDelivery, meetingBoard, remind, saveMeeting, shareMeeting } from './_lib/meetings.js';

/** The interview board as the admin screen shows it. */
async function interviewBoard() {
  const settings = await getInterviewSettings();
  const waiting = [];
  const [rows, panel] = await Promise.all([loadBoard(settings, waiting), loadPanel()]);
  return { settings, candidates: boardView(rows, settings), waiting: waiting.map((f) => f.customer?.name || f.customer?.rollNo || ''), email: brevoConfigured(), ...panelForAdmin(panel) };
}

function portalUrl(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const proto = req.headers['x-forwarded-proto'] || (String(host).startsWith('localhost') ? 'http' : 'https');
  return `${String(proto).split(',')[0]}://${String(host).split(',')[0]}/login`;
}

const PATCHABLE = {
  merch: { fulfilment: ['to_collect', 'collected'], adminNote: 'text', person: 'person', print: 'print' },
  membership: {
    ieteMemberId: 'id60',
    cardIssued: 'bool',
    adminNote: 'text',
    certificateIssued: 'bool',
    certificateTitle: 'text',
    certificateUrl: 'url',
  },
  fest: {
    person: 'person',
    teamName: 'text',
    teammates: 'names',
    college: 'text',
    track: 'text',
    answers: 'answers',
    checkedIn: 'bool',
    adminNote: 'text',
    slot: 'text',
    whatsappLink: 'url',
    specialNotes: 'text',
    certificateIssued: 'bool',
    certificateTitle: 'text',
    certificateUrl: 'url',
  },
  message: { adminNote: 'text' },
  profile: { adminNote: 'text' },
};

const PERSON = { name: 100, rollNo: 30, phone: 20, email: 120 };
const NEEDED = { name: 'Enter the name.', rollNo: 'Enter the roll number.' };
const personFrom = (input = {}) => {
  const person = Object.fromEntries(Object.entries(PERSON).filter(([key]) => input?.[key] !== undefined).map(([key, max]) => [key, clean(input[key], max)]));
  for (const [key, message] of Object.entries(NEEDED)) if (person[key] === '') throw httpError(400, message);
  if (person.rollNo) person.rollNo = person.rollNo.toUpperCase();
  if (person.email !== undefined && !isEmail(person.email)) throw httpError(400, 'Please enter a valid email address.');
  if (person.email) person.email = person.email.toLowerCase();
  return person;
};

/** Whose record it is. The student portal shows it to whoever owns the email. */
function setPerson(rec, input) {
  const person = personFrom(input);
  const { name = '', rollNo = '' } = rec.leader || rec.customer || {};
  // Someone alone is their own team, and has a pass with the roll number of before on their phone
  if (person.name && rec.teamName === name) rec.teamName = person.name;
  if (rec.kind === 'fest' && person.rollNo && rollNo && person.rollNo !== rollNo) rec.rollNosBefore = [...new Set([...(rec.rollNosBefore || []), rollNo])];
  rec.customer = { ...rec.customer, ...person };
  if (rec.leader) rec.leader = { ...rec.leader, ...person };
}

function setAnswers(rec, changes, questions) {
  const { answers, error } = correctAnswers(rec.customAnswers, questions, changes);
  if (error) throw httpError(400, error);
  rec.customAnswers = answers;
}

function applyPatch(rec, patch = {}, questions = []) {
  const rules = PATCHABLE[rec.kind] || {};
  for (const [key, value] of Object.entries(patch)) {
    const rule = rules[key];
    if (!rule) throw httpError(400, `Cannot change ${key}.`);
    if (rule === 'text') rec[key] = clean(value, 500);
    else if (rule === 'id60') rec[key] = clean(value, 60);
    else if (rule === 'url') rec[key] = cleanUrl(value);
    else if (rule === 'person') setPerson(rec, value);
    else if (rule === 'print') rec.printDetails = { ...rec.printDetails, ...personFrom({ name: value?.name, rollNo: value?.rollNo }) };
    else if (rule === 'names') rec[key] = (Array.isArray(value) ? value : []).map((name) => clean(name, 100)).filter(Boolean).slice(0, 30);
    else if (rule === 'answers') setAnswers(rec, value, questions);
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
      drive: gdriveConfigured() ? 'gdrive' : isProdEnv() ? 'none' : 'file',
      payments: paymentMode(),
      webhook: webhookConfigured(),
      canEmail: brevoConfigured(),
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

  if (action === 'interview-room' && req.method === 'GET') return sendJson(res, 200, await roomForAdmin());

  if (action === 'feedback' && req.method === 'GET') {
    const { event } = getQuery(req);
    return sendJson(res, 200, event ? await feedbackOf(event) : await feedbackOverview());
  }

  if (action === 'meetings' && req.method === 'GET') return sendJson(res, 200, await meetingBoard());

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
    let out = null;
    if (job === 'settings') await saveInterviewSettings(body.settings || {});
    else if (job === 'schedule') await scheduleAsAdmin(settings, body);
    else if (job === 'rearrange') await rearrangeAsAdmin(settings, body);
    else if (job === 'status') await setStatusAsAdmin(settings, body);
    else if (job === 'update') await updateRow(settings, body);
    else if (job === 'evaluation') await saveEvaluationAsAdmin(settings, body);
    else if (job === 'delete-evaluation') await deleteEvaluation(settings, body);
    else if (job === 'delete') out = await deleteCandidates(settings, body.ids);
    else if (job === 'guest-link') await setGuestLink(settings, body);
    else if (job === 'panel-link') return sendJson(res, 200, await panelLink(req, settings, body));
    else if (job === 'assign-teams') out = await assignTeams(settings);
    else if (job === 'select-top') out = await selectTop(settings, body.seats);
    else if (job === 'add-eb') await addManualMember(settings, body);
    else if (job === 'notify') {
      if (!brevoConfigured()) {
        throw httpError(503, 'Email is not set up on the server (BREVO_API_KEY), so invitations cannot be sent. Tell students their time another way; they can still join from their portal.');
      }
      out = await emailTimes(settings, body.ids, portalUrl(req));
    } else throw httpError(400, 'Unknown interview action.');
    followTimes();
    return sendJson(res, 200, { ...(await interviewBoard()), ...out });
  }

  if (action === 'delete-aadhaar') {
    const rec = await getRecord('membership', body.id);
    let deletedCount = 0;
    for (const slot of ['aadhaarFront', 'aadhaarBack']) {
      if (rec.kyc?.[slot]?.fileId) {
        const ok = await deleteKycFile(rec.kyc[slot]);
        if (ok) deletedCount++;
      }
      // Uploaded Google Form answers only have a link; the photo itself stays in the form owner's Drive
      if (rec.kyc?.[slot]) delete rec.kyc[slot];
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
      throw httpError(400, `Wrong event: this pass belongs to "${eventFacts(rec, await getRecentContent()).eventName}".`);
    }
    if (rec.status !== 'paid' && rec.status !== 'confirmed') {
      throw httpError(400, `Payment is not confirmed for ${rec.id} (status: ${rec.status || 'pending'}).`);
    }
    const recRoll = String(rec.leader?.rollNo || rec.customer?.rollNo || '').trim().toUpperCase();
    if (qrRoll && recRoll && qrRoll !== recRoll && !rec.rollNosBefore?.some((roll) => roll.toUpperCase() === qrRoll)) {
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
    const questions = body.patch?.answers ? findEvent(await getRecentContent(), rec.eventId, rec.divisionSlug)?.event?.customFields : [];
    applyPatch(rec, body.patch, questions);
    const saved = await saveRecord(rec);
    if (saved.kind === 'membership' && saved.hqStatus === 'accepted') await saveRecord(activeCopyOf(saved));
    return sendJson(res, 200, { record: saved });
  }

  if (action === 'set-status') return sendJson(res, 200, await setStatus(body));

  if (action === 'accept-member') {
    const rec = await getRecord('membership', body.id);
    if (!isPaid(rec)) {
      throw httpError(400, 'Only paid or confirmed membership applications can be accepted.');
    }
    checkDates(body);
    return sendJson(res, 200, await acceptMembership(rec, body));
  }

  if (action === 'bulk-accept-members') {
    checkDates(body);
    const { updated, skipped } = await changeMany(body.ids, (rec) =>
      acceptMembership(rec, { acceptedAt: body.acceptedAt, expiresAt: body.expiresAt, sendEmails: body.sendEmails })
    );
    return sendJson(res, 200, { ok: true, accepted: updated, updated, skipped });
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
      if (saved.hqStatus === 'accepted') await saveRecord(activeCopyOf(saved));
      updated++;
    }
    return sendJson(res, 200, { ok: true, updated });
  }

  if (action === 'process-members') {
    const out = await changeMany(body.ids, processMembership);
    if (!out.updated) throw httpError(400, 'Only paid or confirmed membership applications can be in process.');
    return sendJson(res, 200, out);
  }

  if (action === 'reject-member') {
    const rec = await getRecord('membership', body.id);
    return sendJson(res, 200, { record: await rejectMembership(rec, body) });
  }

  if (action === 'bulk-reject-members') {
    const { updated, skipped } = await changeMany(body.ids, (rec) => rejectMembership(rec, body));
    return sendJson(res, 200, { ok: true, updated, skipped });
  }

  // Spreadsheets, read in the admin's browser: answers of the club's Google Forms, and members HQ has accepted
  if (action === 'upload-applications') return sendJson(res, 200, await uploadApplications(body));
  if (action === 'upload-recruitment') return sendJson(res, 200, await uploadRecruitment(body));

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
    return sendJson(res, 200, { ok: true, ...(await deleteRecords(body.kind, body.ids || [body.id])) });
  }

  if (action === 'feedback-settings') return sendJson(res, 200, await saveFeedbackSettings(body));
  if (action === 'feedback-ask') return sendJson(res, 200, await askForFeedback(req, body));

  if (action === 'meeting-save') return sendJson(res, 200, await saveMeeting(body));
  if (action === 'meeting-cancel') return sendJson(res, 200, await cancelMeeting(body));
  if (action === 'meeting-share') return sendJson(res, 200, await shareMeeting(body));
  if (action === 'meeting-remind') return sendJson(res, 200, await remind(req, body));
  if (action === 'meeting-delivery') return sendJson(res, 200, await checkDelivery(body));

  if (action === 'add-member') return sendJson(res, 200, await addMember(body));
  if (action === 'edit-student') return sendJson(res, 200, await editStudent(body));
  if (action === 'replace-photo') return sendJson(res, 200, await replacePhoto(body));
  if (action === 'settle-due') return sendJson(res, 200, await settleByAdmin(body));
  if (action === 'merge-members') return sendJson(res, 200, await mergeMembers(body));
  if (action === 'keep-apart') return sendJson(res, 200, await keepApart(body));

  if (action === 'approve-profile') {
    const rec = await getRecord('profile', body.id);
    if (rec.status === 'approved') throw httpError(400, 'Already approved.');
    const person = {
      id: personIdOf(rec),
      name: rec.name,
      roleType: rec.roleType,
      title: rec.title,
      batch: rec.batch,
      org: '',
      wing: rec.wing || '',
      initials: initialsOf(rec.name),
      avatarColor: 'from-iete-600 to-iete-950',
      availability: '',
      topics: rec.topics
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      bio: rec.bio,
      linkedin: rec.linkedin || '',
      instagram: rec.instagram || '',
      github: '',
      email: rec.email || '',
    };
    const { updatedAt } = await saveSections(
      { directory: (list) => [person, ...list.filter((p) => p.id !== person.id)] },
      { what: `Added ${person.name} to People` }
    );
    rec.status = 'approved';
    await saveRecord(rec);
    return sendJson(res, 200, { record: rec, person, updatedAt });
  }

  throw httpError(400, 'Unknown admin action.');
});
