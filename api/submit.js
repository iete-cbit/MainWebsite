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

function safeUrl(value) {
  const v = clean(value, 300);
  return /^https:\/\/[^\s]+$/i.test(v) ? v : '';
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

  // Seat and join requests go to the same admin inbox as messages, marked with a category.
  if (body.type === 'seat' || body.type === 'join') {
    const seat = body.type === 'seat';
    const target = clean(body.target, 160);
    const rec = {
      id: makeId(seat ? 'SEAT' : 'JOIN'),
      kind: 'message',
      category: body.type,
      status: 'new',
      createdAt,
      personName: target,
      senderName: clean(body.name, 80),
      rollNo: clean(body.rollNo, 30).toUpperCase(),
      senderContact: clean(body.email, 160).toLowerCase(),
      topic: seat ? 'Seat reservation' : 'Join or pitch a project',
      message: seat ? `Please reserve a seat for ${target}.` : clean(body.message, 2000),
    };
    if (!target || !rec.senderName || !rec.rollNo || !rec.message) {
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
