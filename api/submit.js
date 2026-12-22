/**
 * POST /api/submit – public forms that the admin team reviews.
 *   { type: 'message', personId, personName, senderName, senderContact, topic, message }
 *   { type: 'seat', target, name, rollNo, email }          – Reserve Seat on an event
 *   { type: 'join', target, name, rollNo, email, message } – Join or pitch a project in a wing
 *   { type: 'profile', name, roleType, batch, title, wing, topics, bio, linkedin, instagram, email }
 */
import crypto from 'node:crypto';
import { route, sendJson, readBody, httpError, clean, isEmail, makeId, clientIp } from './_lib/http.js';
import { incrWithTtl } from './_lib/store.js';
import { saveRecord } from './_lib/records.js';
import { sendInboxNotification } from './_lib/brevo.js';
import { getMemberSession, getStudentByEmail, getActiveMembershipStatus } from './_lib/memberAuth.js';
import { getPublished } from './_lib/content.js';
import { verifyPitchToken } from './_lib/gdrive.js';

function safeUrl(value) {
  const v = clean(value, 300);
  return /^https:\/\/[^\s]+$/i.test(v) ? v : '';
}

function cleanHttpUrl(value) {
  const raw = clean(value, 500);
  if (!raw) return '';
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    // invalid url
  }
  return '';
}

export default route(async (req, res) => {
  if (req.method !== 'POST') throw httpError(405, 'Method not allowed');

  const body = await readBody(req);
  const ip = clientIp(req);
  // Campus Wi-Fi safe: generous shared-IP ceiling + tight per-sender cap.
  const ipCount = await incrWithTtl(`submit:ip:${ip}`, 10 * 60);
  if (ipCount > 80) throw httpError(429, 'Too many submissions right now. Please try again shortly.');
  const senderKey = clean(body.senderContact || body.email || body.senderName || body.name, 120).toLowerCase();
  if (senderKey) {
    const senderHash = crypto.createHash('sha256').update(`${ip}:${senderKey}`).digest('hex').slice(0, 16);
    const senderCount = await incrWithTtl(`submit:s:${senderHash}`, 10 * 60);
    if (senderCount > 10) throw httpError(429, 'Too many submissions from this contact. Please try again later.');
  }

  const createdAt = new Date().toISOString();

  if (body.type === 'message') {
    const rec = {
      id: makeId('MSG'),
      kind: 'message',
      status: 'new',
      createdAt,
      personId: clean(body.personId, 80),
      personName: clean(body.personName, 80),
      senderName: clean(body.senderName, 80),
      senderContact: clean(body.senderContact, 160),
      topic: clean(body.topic, 120),
      message: clean(body.message, 2000),
    };
    if (!rec.senderName || !rec.senderContact || !rec.message) {
      throw httpError(400, 'Please fill in your name, contact and message.');
    }
    await saveRecord(rec);
    await sendInboxNotification(rec);
    return sendJson(res, 200, { ok: true, id: rec.id });
  }

  // Project pitches & wing join requests require a logged-in student account and support docs + links.
  if (body.type === 'join') {
    const session = getMemberSession(req);
    if (!session) {
      throw httpError(401, 'Please sign in first to join a wing or pitch a project.');
    }
    const student = await getStudentByEmail(session.email);
    const target = clean(body.target, 160);
    const pitchMode = body.mode === 'join' ? 'join' : 'pitch';
    const projectTitle = clean(body.projectTitle, 140);
    const teamMembers = clean(body.teamMembers, 400);
    const message = clean(body.message, 4000);

    // Joining a wing or pitching a project strictly requires a CBIT student with an active, non-expired membership.
    if (!student?.isCbitStudent) {
      throw httpError(403, 'Joining a wing or pitching a project is available only to active CBIT IETE members.');
    }
    const { content } = await getPublished();
    const planMap = new Map((content.membershipPlans || []).map((p) => [p.id, p]));
    const status = await getActiveMembershipStatus(session.email, planMap);
    if (!status.active) {
      const actionText = pitchMode === 'pitch' ? 'pitch a project' : 'join a wing';
      const msg =
        status.state === 'pending_hq'
          ? `Your membership application is awaiting approval. You can ${actionText} once it is active.`
          : status.state === 'expired'
          ? `Your membership has expired. Renew your membership to ${actionText}.`
          : `An active IETE membership is required to ${actionText}.`;
      throw httpError(403, msg);
    }

    if (!target) throw httpError(400, 'Please choose a technical wing.');
    if (pitchMode === 'pitch' && !projectTitle) {
      throw httpError(400, 'Please enter a project title.');
    }
    if (!message) {
      throw httpError(400, pitchMode === 'pitch' ? 'Please describe your project idea.' : 'Please add a short note about your interest.');
    }

    const rawLinks = Array.isArray(body.links) ? body.links.slice(0, 8) : [];
    const links = [];
    for (const item of rawLinks) {
      const rawUrl = clean(item?.url, 500);
      if (!rawUrl) continue;
      const url = cleanHttpUrl(rawUrl);
      if (!url) throw httpError(400, `Please enter a valid link: ${rawUrl}`);
      links.push({
        label: clean(item?.label, 60) || new URL(url).hostname.replace(/^www\./, ''),
        url,
      });
    }

    const rawTokens = Array.isArray(body.attachmentTokens) ? body.attachmentTokens.slice(0, 5) : [];
    const attachments = [];
    const seenIds = new Set();
    for (const tok of rawTokens) {
      const verified = verifyPitchToken(tok, session.email);
      if (!verified) {
        throw httpError(400, 'One of your attached files expired or is invalid. Please re-upload it.');
      }
      if (seenIds.has(verified.fileId)) continue;
      seenIds.add(verified.fileId);
      attachments.push(verified);
    }

    const rec = {
      id: makeId(pitchMode === 'pitch' ? 'PITCH' : 'JOIN'),
      kind: 'message',
      category: 'join',
      pitchMode,
      status: 'new',
      createdAt,
      personName: target,
      projectTitle,
      teamMembers,
      senderName: clean(student?.name || body.name || session.email.split('@')[0], 80),
      rollNo: clean(student?.rollNo || session.rollNo || body.rollNo, 30).toUpperCase(),
      college: clean(student?.college || '', 140),
      aisheCode: clean(student?.aisheCode || '', 30),
      senderContact: session.email,
      senderEmail: session.email,
      topic: pitchMode === 'pitch' ? 'Project Pitch' : 'Wing Join Request',
      message,
      links,
      attachments,
    };
    await saveRecord(rec);
    await sendInboxNotification(rec);
    return sendJson(res, 200, { ok: true, id: rec.id, attachmentCount: attachments.length, linkCount: links.length });
  }

  // Seat reservations go to the same admin inbox as messages, marked with a category.
  if (body.type === 'seat') {
    const target = clean(body.target, 160);
    const rec = {
      id: makeId('SEAT'),
      kind: 'message',
      category: 'seat',
      status: 'new',
      createdAt,
      personName: target,
      senderName: clean(body.name, 80),
      rollNo: clean(body.rollNo, 30).toUpperCase(),
      senderContact: clean(body.email, 160).toLowerCase(),
      topic: 'Seat reservation',
      message: `Please reserve a seat for ${target}.`,
    };
    if (!target || !rec.senderName || !rec.rollNo) {
      throw httpError(400, 'Please fill in all the fields.');
    }
    if (!isEmail(rec.senderContact)) throw httpError(400, 'Please enter a valid email address.');
    await saveRecord(rec);
    await sendInboxNotification(rec);
    return sendJson(res, 200, { ok: true, id: rec.id });
  }

  if (body.type === 'profile') {
    const rec = {
      id: makeId('PROFILE'),
      kind: 'profile',
      status: 'pending',
      createdAt,
      name: clean(body.name, 80),
      roleType: body.roleType === 'Core Committee' ? 'Core Committee' : 'Alumni',
      batch: clean(body.batch, 40),
      title: clean(body.title, 120),
      wing: clean(body.wing, 60),
      topics: clean(body.topics, 200),
      bio: clean(body.bio, 600),
      linkedin: safeUrl(body.linkedin),
      instagram: safeUrl(body.instagram),
      email: clean(body.email, 120),
    };
    if (!rec.name || !rec.batch || !rec.title || !rec.bio) {
      throw httpError(400, 'Please fill in your name, batch, role and a short bio.');
    }
    await saveRecord(rec);
    await sendInboxNotification(rec);
    return sendJson(res, 200, { ok: true, id: rec.id });
  }

  throw httpError(400, 'Unknown form.');
});
