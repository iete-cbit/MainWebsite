/**
 * "Chat with a Student": private chats between a visitor (the asker) and a listed student.
 *
 * What keeps the students comfortable and spam out:
 *  - an asker proves an email address first, and can start only a few chats a day
 *  - the first message is a request: nothing more can be sent until the student answers
 *  - a student gets a limited number of new questions a day, and can take a break, say
 *    "not now", block or report; an asker reported by several students is paused by itself
 *  - emails, phone numbers and "seen" are never shown to the other side
 *
 * Collections: chat (one row per chat), chatmsg-<id> (one row per message, so two people writing at
 * the same moment never overwrite each other) and chatuser (one row per person).
 */
import crypto from 'node:crypto';
import { clean, clientIp, getCookie, httpError } from './http.js';
import { del, getCounter, getJSON, hclear, hdel, hfind, hget, hgetall, hset, incrWithTtl, setJSON } from './store.js';
import {
  clearMemberCookie, cookieAttrs, getMemberSession, getStudentByEmail, maskEmail, normalizeEmail, safeEqual, secretFor,
  validateEmailOrThrow,
} from './memberAuth.js';
import { brevoConfigured, sendChatEmail, sendChatReportEmail, sendMemberOtpEmail } from './brevo.js';
import { getRecentContent } from './content.js';
import { areDeviceKeys, isPushAddress, sendPush } from './push.js';
import { safeLink } from '../../src/utils/links.js';
import { makeText } from '../../src/utils/siteText.js';

const CHATS = 'records:chat';
const USERS = 'records:chatuser';
const messagesOf = (chatId) => `records:chatmsg-${chatId}`;

const COOKIE = 'iete_chat';
const DAY = 24 * 60 * 60;
const SESSION_SECONDS = 90 * DAY;
const LINK_SECONDS = 14 * DAY;
const INVITE_SECONDS = 30 * DAY;
const CODE_SECONDS = 10 * 60;
const MAX_TEXT = 1500;
const MAX_DEVICES = 6;

/* ------------------------------------------------------------------ Rules from the admin panel */

export function chatRules(content) {
  const s = content.chatSettings;
  const number = (value, usual) => (Number(value) > 0 ? Math.round(Number(value)) : usual);
  return {
    on: s.on !== false,
    newPerDay: number(s.newPerDay, 3),
    newPerStudent: number(s.newPerStudent, 5),
    inARow: number(s.inARow, 5),
    reportsToPause: number(s.reportsToPause, 2),
    blockedWords: (Array.isArray(s.blockedWords) ? s.blockedWords : []).map((w) => String(w).trim()).filter(Boolean),
  };
}

/** Web and email addresses. Endings that are also words ("IoT.In the lab") count only with a / after them. */
const LINK = /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|org|xyz|biz|ru|cn|(co|ac|org|edu)\.in)\b|\b[a-z0-9-]+\.[a-z]{2,10}\/\S/i;

function checkWords(text, rules) {
  const found = rules.blockedWords.some((word) => {
    const safe = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^\\p{L}\\p{N}])${safe}($|[^\\p{L}\\p{N}])`, 'iu').test(text);
  });
  if (found) throw httpError(400, 'Some words in this message are not allowed here. Please write it another way.');
}

/** Address of the website for links in emails. Never taken from headers a visitor could make up. */
export function siteOrigin(req, content) {
  const fixed = [content.siteDetails.siteUrl, process.env.SITE_URL, process.env.RENDER_EXTERNAL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
    .map((x) => safeLink(x))
    .find((x) => /^https?:/i.test(x));
  if (fixed) return new URL(fixed).origin;
  const host = String(req.headers.host || 'localhost');
  return `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https'}://${host}`;
}

/* ------------------------------------------------------------------ People */

/** One id per mailbox. Gmail ignores dots and +words, so those do not make a new person. */
export function uidOf(email) {
  let [user = '', domain = ''] = normalizeEmail(email).split('@');
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    user = user.split('+')[0].replace(/\./g, '');
    domain = 'gmail.com';
  }
  return crypto.createHash('sha256').update(`${user}@${domain}`).digest('hex').slice(0, 24);
}

const personOf = (content, uid) => content.directory.find((p) => p.email && uidOf(p.email) === uid) || null;

function makeToken(purpose, data, seconds) {
  const body = Buffer.from(JSON.stringify({ ...data, for: purpose, exp: Date.now() + seconds * 1000 })).toString('base64url');
  return `${body}.${crypto.createHmac('sha256', secretFor('iete-chat')).update(body).digest('base64url')}`;
}

function readToken(token, purpose) {
  const [body, signature] = String(token || '').split('.');
  if (!body || !signature) return null;
  if (!safeEqual(signature, crypto.createHmac('sha256', secretFor('iete-chat')).update(body).digest('base64url'))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return data.for === purpose && data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

const newUser = (email, more = {}) => ({
  id: uidOf(email), email: normalizeEmail(email), name: '', who: '', v: 1, status: '', emailOn: true, devices: [], ...more,
});

async function saveUser(user) {
  const now = new Date().toISOString();
  Object.assign(user, { createdAt: user.createdAt || now, updatedAt: now });
  await hset(USERS, user.id, user);
  touch(user.id);
  return user;
}

const sessionCookie = (req, user) =>
  `${COOKIE}=${makeToken('session', { email: user.email, v: user.v }, SESSION_SECONDS)}; Max-Age=${SESSION_SECONDS}; ${cookieAttrs(req)}`;

export const clearChatCookie = (req) => `${COOKIE}=; Max-Age=0; ${cookieAttrs(req)}`;

/** The email behind a request, without asking the database. */
const emailOf = (req) => readToken(getCookie(req, COOKIE), 'session')?.email || getMemberSession(req)?.email || '';

/** Who is asking: from a chat sign-in, or from the student portal when they are signed in there. */
async function userOf(req) {
  const session = readToken(getCookie(req, COOKIE), 'session');
  if (session) {
    const user = await hget(USERS, uidOf(session.email));
    if (user && user.v === session.v) return user;
  }
  const member = getMemberSession(req);
  if (!member) return null;
  return (await hget(USERS, uidOf(member.email))) || portalUser(member.email);
}

async function portalUser(email) {
  const student = await getStudentByEmail(email);
  return newUser(email, { name: clean(student?.name, 60), who: student?.isCbitStudent ? 'CBIT student' : '' });
}

async function requireUser(req) {
  const user = await userOf(req);
  if (!user) throw httpError(401, 'Please sign in to chat.');
  return user;
}

function requireAllowed(user, rules, content) {
  if (!rules.on) throw httpError(403, 'Chat is switched off at the moment. Please try again later.');
  if (user.status === 'paused') {
    throw httpError(403, `Your chats are paused after a report. Write to ${content.aboutConfig.email} if this is a mistake.`);
  }
}

/* ------------------------------------------------------------------ Signing in */

const THROWAWAY = new Set([
  '10minutemail.com', 'dispostable.com', 'emailondeck.com', 'fakeinbox.com', 'getnada.com', 'grr.la', 'guerrillamail.com',
  'mail.tm', 'maildrop.cc', 'mailinator.com', 'mailnesia.com', 'mintemail.com', 'moakt.com', 'sharklasers.com',
  'temp-mail.org', 'tempmail.com', 'tempmailo.com', 'throwawaymail.com', 'trashmail.com', 'yopmail.com',
]);

export async function sendCode(req, body) {
  if ((await incrWithTtl(`chat-code-ip:${clientIp(req)}`, 10 * 60)) > 40) {
    throw httpError(429, 'Too many requests right now. Please wait a few minutes.');
  }
  const email = validateEmailOrThrow(body.email);
  if (THROWAWAY.has(email.split('@')[1])) throw httpError(400, 'Please use your own email address, not a temporary one.');
  const id = uidOf(email);
  if ((await getCounter(`chat-code-wait:${id}`)) >= 1) {
    throw httpError(429, 'A code was just sent. Please wait a minute before asking for another.');
  }
  if ((await incrWithTtl(`chat-code-day:${id}`, DAY)) > 12) {
    throw httpError(429, 'Too many codes were sent to this email today. Please try again tomorrow.');
  }
  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(12).toString('hex');
  await setJSON(
    `chat-code:${id}`,
    { email, salt, hash: hashCode(code, salt), expiresAt: Date.now() + CODE_SECONDS * 1000 },
    CODE_SECONDS
  );
  await incrWithTtl(`chat-code-wait:${id}`, 60);
  if (brevoConfigured()) await sendMemberOtpEmail({ to: email, code, purpose: 'Chat Sign-in' });
  else console.log(`[TEMP OTP] Chat code for ${email}: ${code} (expires in 10 min)`);
  return { ok: true, sentTo: maskEmail(email), devMode: !brevoConfigured() };
}

const hashCode = (code, salt) => crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');

export async function useCode(req, body) {
  const email = validateEmailOrThrow(body.email);
  const id = uidOf(email);
  const saved = await getJSON(`chat-code:${id}`);
  if (!saved || saved.expiresAt <= Date.now()) throw httpError(400, 'This code has expired. Please ask for a new one.');
  if ((await incrWithTtl(`chat-code-try:${saved.salt}`, CODE_SECONDS)) > 5) {
    throw httpError(429, 'Too many wrong codes. Please ask for a new one.');
  }
  if (!safeEqual(hashCode(clean(body.code, 10), saved.salt), saved.hash)) {
    throw httpError(400, 'That code is not right. Please check the email again.');
  }
  await del(`chat-code:${id}`);
  return signIn(req, (await hget(USERS, id)) || (await portalUser(email)));
}

async function signIn(req, user) {
  if (!user.signedIn) await saveUser(Object.assign(user, { signedIn: true }));
  return { user, cookie: sessionCookie(req, user) };
}

/**
 * The button in our emails: signs the receiver in to their chats. An admin can also copy an
 * invitation, so it works only for someone who has never signed in and has no chats to read yet.
 */
export async function useLink(req, body) {
  const token = clean(body.token, 2000);
  const link = readToken(token, 'link');
  if (link) {
    const user = await hget(USERS, uidOf(link.email));
    if (user && user.v === link.v) return signIn(req, user);
  }
  const invite = readToken(token, 'invite');
  if (invite && personOf(await getRecentContent(), uidOf(invite.email))) {
    const user = (await hget(USERS, uidOf(invite.email))) || newUser(invite.email);
    if (!user.signedIn) return signIn(req, user);
  }
  throw httpError(400, 'This link no longer works. Please sign in with your email instead.');
}

/** Signing out here also signs out of the student portal, so nothing stays open on a shared computer. */
export async function signOut(req, { everywhere } = {}) {
  if (everywhere) {
    const user = await requireUser(req);
    await saveUser(Object.assign(user, { v: user.v + 1, devices: [] }));
  }
  return [clearChatCookie(req), clearMemberCookie(req)];
}

export async function describeMe(user) {
  if (!user) return { signedIn: false };
  const content = await getRecentContent();
  const person = personOf(content, user.id);
  return {
    signedIn: true,
    name: user.name || person?.name || '',
    who: user.who || '',
    email: user.email,
    emailOn: user.emailOn !== false,
    emailWorks: brevoConfigured(),
    paused: user.status === 'paused',
    person: person ? { id: person.id, name: person.name } : null,
    answers: Boolean(person) && user.answers === 'yes',
    away: Boolean(user.away),
    perDay: String(user.perDay || chatRules(content).newPerStudent),
  };
}

export const me = async (req) => describeMe(await userOf(req));

export async function saveSettings(req, body) {
  const user = await requireUser(req);
  const content = await getRecentContent();
  if (body.name !== undefined) setName(user, body.name, chatRules(content));
  if (body.who !== undefined) user.who = clean(body.who, 40);
  if (body.emailOn !== undefined) user.emailOn = Boolean(body.emailOn);
  if (body.away !== undefined) user.away = Boolean(body.away);
  if (body.perDay !== undefined) user.perDay = Math.min(50, Math.max(1, Math.round(Number(body.perDay)) || 5));
  if (body.answers && personOf(content, user.id)) {
    Object.assign(user, { answers: 'yes', listed: 'yes', away: false, joinedAt: user.joinedAt || new Date().toISOString() });
  }
  await saveUser(user);
  statesAt = 0;
  return describeMe(user);
}

function setName(user, value, rules) {
  const name = clean(String(value).replace(/[\p{C}\s]+/gu, ' '), 60);
  if (name.length < 2) throw httpError(400, 'Please enter your name.');
  if (LINK.test(name)) throw httpError(400, 'Please enter your name, without a web address.');
  checkWords(name, rules);
  user.name = name;
}

/* ------------------------------------------------------------------ Notifications on a device */

const deviceOwner = (address) => `chat-device:${crypto.createHash('sha256').update(address).digest('hex').slice(0, 32)}`;
const withoutDevice = (user, address) => ({ ...user, devices: (user.devices || []).filter((d) => d.address !== address) });

export async function addDevice(req, body) {
  const user = await requireUser(req);
  const device = { address: String(body.address || ''), key: String(body.key || ''), auth: String(body.auth || '') };
  const { address } = device;
  if (!isPushAddress(address) || !areDeviceKeys(device.key, device.auth)) {
    throw httpError(400, 'Notifications do not work in this browser. We will email you instead.');
  }
  // A phone or computer shows the messages of one person: the last one who signed in there
  const before = (await getJSON(deviceOwner(address)))?.user;
  const known = before === user.id && user.devices?.some((d) => d.address === address && d.key === device.key);
  if (!known) {
    if (before && before !== user.id) {
      const earlier = await hget(USERS, before);
      if (earlier) await saveUser(withoutDevice(earlier, address));
    }
    await setJSON(deviceOwner(address), { user: user.id });
    await saveUser({ ...user, devices: [device, ...withoutDevice(user, address).devices].slice(0, MAX_DEVICES) });
  }
  if (body.quiet) return { ok: true };
  const sent = await sendPush(device, {
    title: 'Notifications are on',
    body: 'New chat messages will pop up here, even when the website is closed.',
    url: '/chats',
    tag: 'chats',
  });
  return { ok: true, sent: sent === 'ok' };
}

export async function removeDevice(req, body) {
  const user = await userOf(req);
  const address = String(body.address || '');
  if (user?.devices?.some((d) => d.address === address)) {
    await saveUser(withoutDevice(user, address));
    await del(deviceOwner(address));
  }
  return { ok: true };
}

/** What the notification about a new message shows. */
async function alertFor(chat, user, content) {
  const view = viewOf(chat, user.id, content);
  const photo = view.role === 'asker' ? content.directory.find((p) => p.id === chat.personId)?.photo : '';
  const text = view.state === 'declined' ? makeText(content)('chat.window.declined', { name: view.name }) : view.last.text;
  const waiting = (await chatsOf(user, content)).filter((c) => c.unread?.[roleOf(c, user.id)] > 0).length;
  return {
    title: `${view.state === 'waiting' ? 'New question from ' : ''}${view.name}${view.unread > 1 ? ` (${view.unread} messages)` : ''}`,
    body: text,
    icon: photo && photo.length < 500 && safeLink(photo) ? photo : '',
    url: `/chats/${chat.id}`,
    tag: chat.id,
    chat: chat.id,
    waiting,
    at: Date.parse(chat.last.at),
  };
}

/** Shows the message on every phone and computer of this person, and forgets those that are gone. */
async function ring(user, chat) {
  const alert = await alertFor(chat, user, await getRecentContent());
  const results = await Promise.all(user.devices.map((d) => sendPush(d, alert)));
  const gone = user.devices.filter((_, i) => results[i] === 'gone').map((d) => d.address);
  if (!gone.length) return;
  const latest = await hget(USERS, user.id);
  await saveUser({ ...latest, devices: latest.devices.filter((d) => !gone.includes(d.address)) });
}

/** Tells one side about a new message, unless they have the chat open right now. */
async function tell(chat, role, { origin, email, declined }) {
  const uid = chat[role];
  if (Date.now() - (looking.get(`${uid}:${chat.id}`) || 0) < 10000) return;
  const user = await hget(USERS, uid);
  if (!user) return;
  const jobs = [];
  if (user.devices?.length) jobs.push(ring(user, chat));
  if (email && user.emailOn !== false) {
    const first = role === 'student' && chat.status === 'waiting';
    const kind = declined ? 'chatDeclined' : first ? 'chatNew' : 'chatReply';
    const link = `${origin}/chats/${chat.id}#in=${makeToken('link', { email: user.email, v: user.v }, LINK_SECONDS)}`;
    jobs.push(
      sendChatEmail(kind, {
        to: user.email,
        name: role === 'student' ? chat.askerName : chat.personName,
        message: declined ? '' : chat.last.text,
        about: first ? [chat.askerName, chat.askerWho].filter(Boolean).join(', ') : '',
        link,
      })
    );
  }
  await Promise.allSettled(jobs);
}

/* ------------------------------------------------------------------ Chats */

const startedAt = Date.now();
const changedAt = new Map(); // person -> when something in their chats last changed
const looking = new Map(); // "person:chat" -> when they last had it open
const recent = new Map(); // small limits that only need this server's memory
const queues = new Map();

function touch(...uids) {
  uids.forEach((uid) => changedAt.set(uid, Date.now()));
}

/** Runs jobs with the same name one after another. */
function inTurn(name, job) {
  const run = (queues.get(name) || Promise.resolve()).then(job);
  const quiet = run.catch(() => {});
  queues.set(name, quiet);
  quiet.then(() => queues.get(name) === quiet && queues.delete(name));
  return run;
}

function notTooFast(uid) {
  const now = Date.now();
  const times = (recent.get(uid) || []).filter((t) => now - t < 60 * 1000);
  if (times.length >= 20) throw httpError(429, 'You are sending messages very quickly. Please wait a moment.');
  recent.set(uid, [...times, now]);
  if (recent.size > 5000) recent.clear();
  if (looking.size > 5000) looking.clear();
}

const other = (role) => (role === 'asker' ? 'student' : 'asker');
const roleOf = (chat, uid) => (chat.asker === uid ? 'asker' : chat.student === uid ? 'student' : '');

async function chatsOf(user, content) {
  const [asked, answered] = await Promise.all([
    hfind(CHATS, 'asker', user.id),
    user.answers === 'yes' || personOf(content, user.id) ? hfind(CHATS, 'student', user.id) : [],
  ]);
  return [...asked, ...answered];
}

/** The chat as one side sees it. A blocked asker is only told that the student cannot answer. */
function viewOf(chat, uid, content) {
  const role = roleOf(chat, uid);
  const person = content.directory.find((p) => p.id === chat.personId);
  let state = chat.status;
  if (chat.closed) state = chat.closed === role ? 'blocked' : role === 'asker' ? 'declined' : 'closed';
  else if (role === 'asker' && !(person?.email && uidOf(person.email) === chat.student)) state = 'gone';
  const rules = chatRules(content);
  const tooMany = role === 'asker' && state === 'open' && chat.streak >= rules.inARow;
  return {
    id: chat.id,
    role,
    personId: chat.personId,
    name: role === 'asker' ? chat.personName : chat.askerName,
    about: role === 'asker' ? person?.title || '' : chat.askerWho,
    topic: chat.topic,
    state,
    tooMany,
    canWrite: rules.on && !tooMany && (role === 'asker' ? state === 'open' : ['waiting', 'open', 'declined'].includes(state)),
    unread: chat.unread?.[role] || 0,
    reported: Boolean(chat.report && chat.report.by === role),
    last: { id: chat.last.id, mine: chat.last.by === role, text: chat.last.text, at: chat.last.at },
  };
}

async function listMessages(chatId) {
  const all = await hgetall(messagesOf(chatId), { limit: 400 });
  return all.sort((a, b) => a.id.localeCompare(b.id));
}

async function saveChat(chat) {
  chat.updatedAt = new Date().toISOString();
  await hset(CHATS, chat.id, chat);
  touch(chat.asker, chat.student);
}

async function addMessage(chat, role, text) {
  const at = new Date();
  const message = {
    id: `${at.getTime().toString(36).padStart(9, '0')}-${crypto.randomBytes(4).toString('hex')}`,
    by: role,
    text,
    createdAt: at.toISOString(),
  };
  await hset(messagesOf(chat.id), message.id, message);
  chat.last = { id: message.id, by: role, text: text.slice(0, 200), at: message.createdAt };
  chat.count = (chat.count || 0) + 1;
  chat.streak = role === 'asker' ? (chat.streak || 0) + 1 : 0;
  chat.unread = { ...chat.unread, [role]: 0, [other(role)]: (chat.unread?.[other(role)] || 0) + 1 };
  chat.hidden = {};
  // One email per chat until it is opened
  const email = !chat.mailed?.[other(role)];
  chat.mailed = { ...chat.mailed, [role]: false, [other(role)]: true };
  return email;
}

/**
 * Everything the chat screen needs. The screen asks every few seconds, so when nothing changed
 * since its last answer (`t`) this replies without reading the database.
 */
export async function sync(req, { id = '', m = '', t = 0 }) {
  const email = emailOf(req);
  if (!email) return { signedIn: false };
  const uid = uidOf(email);
  const now = Date.now();
  if (id) looking.set(`${uid}:${id}`, now);
  const since = Number(t) || 0;
  if (since > startedAt && now - since < 20000 && since > (changedAt.get(uid) || 0)) return { signedIn: true, same: true };

  const [user, content] = await Promise.all([userOf(req), getRecentContent()]);
  if (!user) return { signedIn: false };
  const chats = await chatsOf(user, content);
  const views = chats
    .filter((c) => !c.hidden?.[roleOf(c, user.id)] || c.id === id)
    .map((c) => viewOf(c, user.id, content))
    .sort((a, b) => b.last.at.localeCompare(a.last.at));
  const open = views.find((c) => c.id === id);
  return {
    signedIn: true,
    t: now,
    on: chatRules(content).on,
    chats: views,
    unread: views.filter((c) => c.unread > 0).length,
    // The messages are sent again only when there is a newer one
    messages:
      open && open.last.id !== m
        ? (await listMessages(id)).map((x) => ({ id: x.id, mine: x.by === open.role, text: x.text, at: x.createdAt }))
        : undefined,
  };
}

/** Which listed students can be written to: { personId: 'open' | 'away' | 'full' }. Others have not joined. */
let states = null;
let statesAt = 0;
export async function studentStates() {
  const content = await getRecentContent();
  const rules = chatRules(content);
  if (!rules.on) return { on: false, people: {} };
  if (Date.now() - statesAt > 15000) {
    const [users, chats] = await Promise.all([hfind(USERS, 'answers', 'yes'), hgetall(CHATS, { limit: 500 })]);
    states = { users: new Map(users.map((u) => [u.id, u])), chats };
    statesAt = Date.now();
  }
  const people = {};
  for (const person of content.directory) {
    const user = person.email && states.users.get(uidOf(person.email));
    if (user) people[person.id] = user.away ? 'away' : isFull(user, states.chats, rules) ? 'full' : 'open';
  }
  return { on: true, people };
}

const inLastDay = (chat) => Date.parse(chat.createdAt) > Date.now() - DAY * 1000;
const isFull = (user, chats, rules) =>
  chats.filter((c) => c.student === user.id && inLastDay(c)).length >= (user.perDay || rules.newPerStudent);

export async function startChat(req, body) {
  const user = await requireUser(req);
  const content = await getRecentContent();
  const rules = chatRules(content);
  requireAllowed(user, rules, content);
  if (body.name !== undefined || !user.name) {
    setName(user, body.name ?? personOf(content, user.id)?.name ?? '', rules);
  }
  if (body.who !== undefined) user.who = clean(body.who, 40);

  const text = clean(body.text, MAX_TEXT);
  if (text.length < 10) throw httpError(400, 'Please write your question in a few more words.');
  if (LINK.test(text)) throw httpError(400, 'Please leave web and email addresses out of the first message. You can share links after you get a reply.');
  checkWords(text, rules);

  const person = content.directory.find((p) => p.id === body.personId);
  const student = person?.email ? await hget(USERS, uidOf(person.email)) : null;
  if (!person || student?.answers !== 'yes') throw httpError(404, 'This student does not answer chats yet. Please choose someone else.');
  if (student.id === user.id) throw httpError(400, 'This is your own profile.');

  const { chat, email } = await inTurn('start', async () => {
    const mine = await hfind(CHATS, 'asker', user.id);
    const before = mine.find((c) => c.student === student.id && c.personId === person.id);
    if (before) return { chat: before };
    if (student.away) throw httpError(409, `${person.name} is taking a break right now. Please choose someone else.`);
    if (mine.filter(inLastDay).length >= rules.newPerDay) {
      throw httpError(429, `You can start ${rules.newPerDay} new chat${rules.newPerDay === 1 ? '' : 's'} a day. Please try again tomorrow.`);
    }
    if (isFull(student, await hfind(CHATS, 'student', student.id), rules)) {
      throw httpError(429, `${person.name} has enough new questions for today. Please try tomorrow, or choose someone else.`);
    }
    await saveUser(Object.assign(user, { signedIn: true }));
    const made = {
      id: crypto.randomBytes(9).toString('hex'),
      status: 'waiting',
      createdAt: new Date().toISOString(),
      asker: user.id,
      askerName: user.name,
      askerWho: user.who,
      student: student.id,
      personId: person.id,
      personName: person.name,
      topic: clean(body.topic, 60),
      closed: '',
    };
    const mail = await addMessage(made, 'asker', text);
    await saveChat(made);
    statesAt = 0;
    return { chat: made, email: mail };
  });
  if (email !== undefined) await tell(chat, 'student', { origin: siteOrigin(req, content), email });
  return { id: chat.id, existed: email === undefined };
}

/** Loads a chat, lets `change` edit it as one of its two sides, and saves it. */
async function changeChat(req, id, change) {
  const user = await requireUser(req);
  const content = await getRecentContent();
  return inTurn(`chat:${id}`, async () => {
    const chat = await hget(CHATS, clean(id, 40));
    const role = chat && roleOf(chat, user.id);
    if (!role) throw httpError(404, 'This chat was not found.');
    const extra = await change(chat, role, { user, content, rules: chatRules(content) });
    await saveChat(chat);
    return { chat, role, content, view: viewOf(chat, user.id, content), extra };
  });
}

export async function sendMessage(req, body) {
  const text = clean(body.text, MAX_TEXT);
  if (!text) throw httpError(400, 'Please write a message.');
  const { chat, role, content, view, extra: email } = await changeChat(req, body.id, async (chat, role, { user, content, rules }) => {
    requireAllowed(user, rules, content);
    const now = viewOf(chat, user.id, content);
    if (!now.canWrite) {
      throw httpError(
        403,
        now.tooMany
          ? `You have sent ${rules.inARow} messages in a row. Please wait for a reply.`
          : now.state === 'waiting'
            ? `You can write again once ${now.name} replies.`
            : 'You cannot write in this chat any more.'
      );
    }
    notTooFast(user.id);
    checkWords(text, rules);
    if (role === 'student') chat.status = 'open'; // answering accepts the question
    return addMessage(chat, role, text);
  });
  await tell(chat, other(role), { origin: siteOrigin(req, content), email });
  return { chat: view, message: { id: chat.last.id, mine: true, text, at: chat.last.at } };
}

/** Small changes to a chat by one side. */
export async function actOnChat(req, body) {
  const { chat, content, view } = await changeChat(req, body.id, (chat, role) => {
    const done = {
      read: () => {
        chat.unread = { ...chat.unread, [role]: 0 };
        chat.mailed = { ...chat.mailed, [role]: false };
      },
      hide: () => {
        chat.hidden = { ...chat.hidden, [role]: true };
        chat.unread = { ...chat.unread, [role]: 0 };
      },
      decline: () => {
        if (role !== 'student' || chat.status !== 'waiting') throw httpError(400, 'This question was already answered.');
        chat.status = 'declined';
        chat.unread = { ...chat.unread, student: 0, asker: (chat.unread?.asker || 0) + 1 };
      },
      block: () => {
        if (!chat.closed) chat.closed = role;
        chat.unread = { ...chat.unread, [role]: 0 };
      },
      unblock: () => {
        if (chat.closed === role) chat.closed = '';
      },
    }[body.what];
    if (!done) throw httpError(400, 'Unknown chat action.');
    done();
  });
  // So the asker does not keep waiting
  if (body.what === 'decline') await tell(chat, 'asker', { origin: siteOrigin(req, content), email: true, declined: true });
  return { chat: view };
}

export async function reportChat(req, body) {
  const { chat, role, content, view } = await changeChat(req, body.id, (chat, role) => {
    chat.report = {
      by: role,
      reason: clean(body.reason, 80) || 'Something else',
      note: clean(body.note, 500),
      at: new Date().toISOString(),
      done: '',
    };
    if (!chat.closed) chat.closed = role;
    chat.unread = { ...chat.unread, [role]: 0 };
  });

  // Reported by several students: stop them now, and let the admin decide later
  let paused = false;
  if (role === 'student') {
    const reporters = (await hfind(CHATS, 'asker', chat.asker))
      .filter((c) => c.report?.by === 'student' && c.report.done !== 'fine')
      .map((c) => c.student);
    if (new Set(reporters).size >= chatRules(content).reportsToPause) {
      const asker = await hget(USERS, chat.asker);
      if (asker && asker.status !== 'paused') {
        await saveUser({ ...asker, status: 'paused', pausedAt: new Date().toISOString(), pausedBy: 'reports' });
        paused = true;
      }
    }
  }
  await sendChatReportEmail({
    from: role === 'student' ? chat.personName : chat.askerName,
    about: role === 'student' ? chat.askerName : chat.personName,
    reason: chat.report.reason,
    paused,
    link: `${siteOrigin(req, content)}/admin?tab=chats&view=reports`,
  });
  return { chat: view };
}

/* ------------------------------------------------------------------ Admin panel */

/** Admins see who can answer and how busy they are. They can read a chat only after it was reported. */
export async function adminOverview() {
  const content = await getRecentContent();
  const [listed, chats, paused] = await Promise.all([
    hfind(USERS, 'listed', 'yes'),
    hgetall(CHATS),
    hfind(USERS, 'status', 'paused'),
  ]);
  const users = new Map(listed.map((u) => [u.id, u]));
  const people = content.directory.map((person) => {
    const user = person.email ? users.get(uidOf(person.email)) : null;
    const own = user ? chats.filter((c) => c.student === user.id && c.personId === person.id) : [];
    return {
      personId: person.id,
      state: !person.email ? 'no-email' : user?.answers === 'yes' ? (user.away ? 'away' : 'ready') : user?.invitedAt ? 'invited' : 'not-invited',
      invitedAt: user?.invitedAt || '',
      chats: own.length,
      waiting: own.filter((c) => c.status === 'waiting' && !c.closed).length,
      popUps: Boolean(user?.devices?.length),
    };
  });
  const reports = chats
    .filter((c) => c.report)
    .sort((a, b) => Boolean(a.report.done) - Boolean(b.report.done) || b.report.at.localeCompare(a.report.at))
    .map((c) => ({
      id: c.id, personName: c.personName, askerName: c.askerName, askerWho: c.askerWho,
      report: c.report, askerPaused: paused.some((u) => u.id === c.asker),
    }));
  return {
    people,
    reports,
    openReports: reports.filter((r) => !r.report.done).length,
    paused: paused.map((u) => ({ id: u.id, name: u.name, email: u.email, at: u.pausedAt || '', by: u.pausedBy || '' })),
    emailWorks: brevoConfigured(),
  };
}

export async function adminReadChat(id) {
  const chat = await hget(CHATS, clean(id, 40));
  if (!chat?.report) throw httpError(404, 'Only reported chats can be read here.');
  const asker = await hget(USERS, chat.asker);
  return {
    askerEmail: asker?.email || '',
    messages: (await listMessages(chat.id)).map((x) => ({
      id: x.id, name: x.by === 'asker' ? chat.askerName : chat.personName, asker: x.by === 'asker', text: x.text, at: x.createdAt,
    })),
  };
}

export async function adminInvite(req, body) {
  const content = await getRecentContent();
  const person = content.directory.find((p) => p.id === body.personId);
  if (!person?.email) throw httpError(400, 'Add an email for this student first.');
  const id = uidOf(person.email);
  const user = (await hget(USERS, id)) || newUser(person.email);
  if (user.answers === 'yes') throw httpError(400, `${person.name} has already joined.`);
  const link = `${siteOrigin(req, content)}/chats#in=${makeToken('invite', { email: person.email }, INVITE_SECONDS)}`;
  let sent = false;
  if (body.how === 'email') {
    if (!brevoConfigured()) throw httpError(503, 'Emails are not set up on this server yet. Copy the link and send it to the student yourself.');
    sent = await sendChatEmail('chatInvite', { to: person.email, name: person.name, link });
    if (!sent) throw httpError(502, 'The email could not be sent. Copy the link and send it to the student yourself.');
  }
  await saveUser({ ...user, listed: 'yes', invitedAt: new Date().toISOString() });
  return { ok: true, sent, link: body.how === 'email' ? undefined : link };
}

/** Closes a report: 'fine' (nothing wrong, not counted) or 'handled'. */
export async function adminCloseReport(body) {
  await inTurn(`chat:${body.id}`, async () => {
    const chat = await hget(CHATS, clean(body.id, 40));
    if (!chat?.report) throw httpError(404, 'This report was not found.');
    chat.report.done = body.result === 'fine' ? 'fine' : 'handled';
    if (body.pause) {
      const asker = await hget(USERS, chat.asker);
      if (asker) await saveUser({ ...asker, status: 'paused', pausedAt: new Date().toISOString(), pausedBy: 'admin' });
    }
    await saveChat(chat);
  });
  return adminOverview();
}

export async function adminUnpause(body) {
  const user = await hget(USERS, clean(body.userId, 40));
  if (!user) throw httpError(404, 'This person was not found.');
  await saveUser({ ...user, status: '', pausedAt: '', pausedBy: '' });
  return adminOverview();
}

export async function adminDeleteChat(body) {
  const chat = await hget(CHATS, clean(body.id, 40));
  if (!chat?.report) throw httpError(404, 'Only reported chats can be deleted here.');
  await hclear(messagesOf(chat.id));
  await hdel(CHATS, chat.id);
  touch(chat.asker, chat.student);
  return adminOverview();
}
