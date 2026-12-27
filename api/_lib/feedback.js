/**
 * Feedback after an event.
 *
 * Who may answer: the person who registered, known by an email they proved they own (signed in on the
 * website, or their own link from our email), and the teammates named on that registration. The website
 * only knows the names of teammates, so they use the team's pass ID and choose their name, without an
 * account. Everyone has one answer per event. All of this is checked here on every request.
 *
 * Someone may hide their name. Then nothing that points to them is saved with the answers, and the id
 * of the record is made with a secret of this server, so the admin panel cannot work out who it was.
 */
import crypto from 'node:crypto';
import { clean, clientIp, httpError, inGroups } from './http.js';
import { getJSON, hfind, hget, hgetall, hset, incrWithTtl, setJSON } from './store.js';
import { KINDS, saveRecord } from './records.js';
import { emailsOn, uidOf } from './memberAuth.js';
import { makeToken, provenEmails, readToken, siteOrigin } from './chat.js';
import { getPublished } from './content.js';
import { brevoConfigured, sendFeedbackEmail } from './brevo.js';
import {
  DEFAULT_QUESTIONS, averageRating, checkAnswers, feedbackAddress, feedbackEvents, feedbackState, normalizeQuestions,
} from '../../src/utils/feedback.js';

const getContent = async () => (await getPublished()).content;

const SETTINGS = 'feedback:settings'; // { questions }: asked after every event
const EVENTS = 'feedback:event'; // one per event the admin changed something for
const SECRET = 'feedback:secret';
const LINK_SECONDS = 60 * 24 * 60 * 60;

const isPaid = (rec) => rec?.status === 'paid' || rec?.status === 'confirmed';
const mainEmail = (reg) => reg.customer?.email || reg.leader?.email || '';
const nameOn = (reg) => reg.leader?.name || reg.customer?.name || '';
const teammatesOf = (reg) => (Array.isArray(reg.teammates) ? reg.teammates : []).map((name) => clean(name, 100)).filter(Boolean);

/* ------------------------------------------------------------------ Settings */

async function usualQuestions() {
  const saved = normalizeQuestions((await getJSON(SETTINGS))?.questions);
  return saved.length ? saved : normalizeQuestions(DEFAULT_QUESTIONS);
}

/** What the admin set for one event: { mode, onlyCheckedIn, certificate, questions, asked }. */
const withDefaults = (saved) => ({ mode: '', onlyCheckedIn: false, certificate: false, questions: null, asked: {}, ...saved });
const settingsOf = async (eventId) => withDefaults(await hget(EVENTS, eventId));

const questionsFor = async (settings) => {
  const own = normalizeQuestions(settings.questions || []);
  return own.length ? own : usualQuestions();
};

/* ------------------------------------------------------------------ Who is who */

let secret = null;
/** Kept with the data, not taken from a password: changing that must not let people answer twice. */
function ownSecret() {
  secret ||= (async () => {
    const saved = await getJSON(SECRET);
    if (saved?.key) return saved.key;
    const key = crypto.randomBytes(24).toString('hex');
    await setJSON(SECRET, { key });
    return key;
  })().catch((err) => {
    secret = null;
    throw err;
  });
  return secret;
}

const answerId = async (eventId, who) =>
  `FB-${crypto.createHmac('sha256', await ownSecret()).update(`${eventId}|${who}`).digest('hex').slice(0, 20).toUpperCase()}`;
const leaderId = (eventId, reg) => answerId(eventId, `email:${uidOf(mainEmail(reg))}`);
const teammateId = (eventId, reg, index) => answerId(eventId, `team:${reg.id}:${index}`);

const findEvent = (content, id) => feedbackEvents(content).find((e) => e.ids.includes(id)) || null;

async function registrationsOf(event) {
  const lists = await Promise.all(event.ids.map((id) => hfind(KINDS.fest, 'eventId', id)));
  return lists.flat().filter(isPaid);
}

const TOO_MANY = 'Too many tries at the moment. Please wait a few minutes and try again.';

/**
 * Who is answering: { state: 'ready', reg, id, name, certificate } for the person who registered,
 * { state: 'team', reg } for a teammate with a pass ID, or a state that says why not.
 */
async function whoAnswers(req, event, settings, { token, team }) {
  const link = token ? readToken(clean(token, 2000), 'feedback') : null;
  const emails = link?.event === event.id ? [link.email] : await provenEmails(req);
  const regs = await registrationsOf(event);
  const here = (reg) => !settings.onlyCheckedIn || reg.checkedIn;

  const mine = regs.filter((r) => emailsOn(r).some((e) => emails.includes(e)));
  if (mine.length) {
    const reg = mine.find(here);
    if (!reg) return { state: 'not-here' };
    return { state: 'ready', reg, id: await leaderId(event.id, reg), name: nameOn(reg), certificate: mine.some(hasCertificate) };
  }

  const pass = clean(team, 40).toUpperCase();
  if (pass) {
    const reg = regs.find((r) => r.id === pass);
    if (!reg) {
      // Shared by everyone on the campus Wi-Fi, so many people may mistype before it stops
      if ((await incrWithTtl(`feedback:pass:${clientIp(req)}`, 10 * 60)) > 100) throw httpError(429, TOO_MANY);
      throw httpError(404, `No registration for ${event.name} has the pass ID ${pass}. Please check it with the person who registered your team.`);
    }
    if (!teammatesOf(reg).length) throw httpError(400, 'This pass is for one person. Please sign in with the email it was registered with.');
    return here(reg) ? { state: 'team', reg } : { state: 'not-here' };
  }
  return { state: emails.length ? 'not-registered' : 'signed-out', teams: regs.some((r) => teammatesOf(r).length) };
}

/* ------------------------------------------------------------------ The form */

async function loadEvent(eventId) {
  const event = findEvent(await getContent(), clean(eventId, 120));
  if (!event) throw httpError(404, 'This event was not found. It may have been removed from the website.');
  const settings = await settingsOf(event.id);
  return { event, settings, state: feedbackState(event, settings.mode) };
}

const teamView = async (event, reg) =>
  inGroups(teammatesOf(reg).map((name, index) => ({ name, index })), 8, async ({ name, index }) => ({
    name, sent: Boolean(await hget(KINDS.feedback, await teammateId(event.id, reg, index))),
  }));

/** What the page shows. The questions are only sent to someone who may answer them. */
export async function openFeedback(req, body) {
  const { event, settings, state } = await loadEvent(body.eventId);
  const base = { event: { id: event.id, name: event.name, date: event.date } };
  if (state !== 'open') return { ...base, state };

  const who = await whoAnswers(req, event, settings, body);
  if (who.state === 'team') {
    return { ...base, state: 'team', pass: who.reg.id, names: await teamView(event, who.reg), questions: await questionsFor(settings) };
  }
  if (who.state !== 'ready') return { ...base, ...who };

  const [saved, questions] = await Promise.all([hget(KINDS.feedback, who.id), questionsFor(settings)]);
  return {
    ...base,
    state: 'ready',
    name: who.name,
    questions,
    mine: saved && { rating: saved.rating, answers: saved.answers, hidden: saved.hidden, at: saved.updatedAt },
    team: teammatesOf(who.reg).length ? who.reg.id : '',
    certificate: settings.certificate && !saved && who.certificate,
  };
}

export async function sendFeedback(req, body) {
  const { event, settings, state } = await loadEvent(body.eventId);
  if (state !== 'open') throw httpError(403, state === 'before' ? 'Feedback for this event is not open yet.' : 'Feedback for this event is closed.');
  // A whole hall may answer at once from the same Wi-Fi
  if ((await incrWithTtl(`feedback:ip:${clientIp(req)}`, 10 * 60)) > 1000) throw httpError(429, TOO_MANY);

  const who = await whoAnswers(req, event, settings, body);
  let { id, name } = who;
  if (who.state === 'team') {
    const names = teammatesOf(who.reg);
    const index = Number.isInteger(body.member) ? body.member : -1;
    if (!names[index]) throw httpError(400, 'Please choose your name.');
    id = await teammateId(event.id, who.reg, index);
    name = names[index];
    if (await hget(KINDS.feedback, id)) throw httpError(409, `Feedback from ${name} was already sent. Thank you!`);
  } else if (who.state !== 'ready') {
    throw httpError(403, 'Only people who took part in this event can give feedback.');
  }

  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw httpError(400, 'Please choose 1 to 5 stars for the event.');
  const { answers, error } = checkAnswers(await questionsFor(settings), body.answers);
  if (error) throw httpError(400, error);

  const before = await hget(KINDS.feedback, id);
  const hidden = Boolean(body.hidden);
  await saveRecord({
    id,
    kind: 'feedback',
    eventId: event.id,
    eventName: event.name,
    rating,
    answers,
    hidden,
    name: hidden ? '' : name,
    rollNo: hidden || who.state === 'team' ? '' : clean(who.reg.leader?.rollNo || who.reg.customer?.rollNo, 30),
    team: hidden ? '' : clean(who.reg.teamName, 100),
    createdAt: before?.createdAt || new Date().toISOString(),
  });
  return { ok: true, certificate: Boolean(who.certificate) };
}

/* ------------------------------------------------------------------ The student dashboard */

/** An event certificate appears after check-in, or when the admin issues it. */
export const hasCertificate = (reg) => Boolean(reg.certificateIssued || String(reg.certificateUrl || '').trim() || reg.checkedIn);

/**
 * For the registrations of one student: Map of registration id → { eventId, sent, locked }, only while
 * they can give feedback. `locked`: their certificate opens once they did.
 */
export async function feedbackFor(regs, content) {
  const out = new Map();
  const paid = regs.filter(isPaid);
  if (!paid.length) return out;
  const events = feedbackEvents(content);
  const saved = new Map((await hgetall(EVENTS)).map((s) => [s.id, s]));
  await inGroups(paid, 5, async (reg) => {
    const event = events.find((e) => e.ids.includes(reg.eventId));
    if (!event) return;
    const settings = withDefaults(saved.get(event.id));
    if (feedbackState(event, settings.mode) !== 'open' || (settings.onlyCheckedIn && !reg.checkedIn)) return;
    const sent = Boolean(await hget(KINDS.feedback, await leaderId(event.id, reg)));
    out.set(reg.id, { eventId: event.id, sent, locked: settings.certificate && !sent && hasCertificate(reg) });
  });
  return out;
}

/* ------------------------------------------------------------------ Admin panel */

/** People who can answer: whoever registered, once per email, and all their teammates. */
function peopleIn(regs, settings) {
  const there = regs.filter((r) => !settings.onlyCheckedIn || r.checkedIn);
  const byEmail = new Map(there.map((r) => [uidOf(mainEmail(r)), r]));
  return { leaders: [...byEmail.values()], count: byEmail.size + there.reduce((n, r) => n + teammatesOf(r).length, 0) };
}

const summary = (event, settings, regs, answers) => ({
  id: event.id,
  name: event.name,
  date: event.date,
  endsAt: event.times?.endsAt || 0,
  state: event.gone ? 'closed' : feedbackState(event, settings.mode),
  mode: settings.mode,
  gone: Boolean(event.gone),
  people: peopleIn(regs, settings).count,
  answered: answers.length,
  average: averageRating(answers),
});

/** An event that was deleted from the website keeps its answers. */
const goneEvent = (id, answers) => ({ id, ids: [id], name: answers[0]?.eventName || 'Deleted event', date: '', times: null, gone: true });

export async function feedbackOverview() {
  const [content, regs, answers, saved, questions] = await Promise.all([
    getContent(), hgetall(KINDS.fest), hgetall(KINDS.feedback), hgetall(EVENTS), usualQuestions(),
  ]);
  const paid = regs.filter(isPaid);
  const settings = new Map(saved.map((s) => [s.id, s]));
  const events = feedbackEvents(content);
  const known = new Set(events.map((e) => e.id));
  const gone = [...new Set(answers.map((a) => a.eventId))].filter((id) => !known.has(id));
  return {
    questions,
    events: [...events, ...gone.map((id) => goneEvent(id, answers.filter((a) => a.eventId === id)))].map((event) =>
      summary(event, withDefaults(settings.get(event.id)), paid.filter((r) => event.ids.includes(r.eventId)), answers.filter((a) => a.eventId === event.id))
    ),
  };
}

const answerView = (f) => ({
  id: f.id, rating: f.rating, answers: f.answers, hidden: f.hidden, name: f.name, rollNo: f.rollNo, team: f.team, at: f.updatedAt || f.createdAt,
});

/** One event for the admin: the answers, the settings, and who has not answered yet. */
export async function feedbackOf(eventId) {
  const id = clean(eventId, 120);
  const content = await getContent();
  const found = findEvent(content, id);
  const answers = await hfind(KINDS.feedback, 'eventId', found?.id || id);
  if (!found && !answers.length) throw httpError(404, 'This event was not found. It may have been deleted.');
  const event = found || goneEvent(id, answers);
  const [settings, regs, usual] = await Promise.all([settingsOf(event.id), registrationsOf(event), usualQuestions()]);
  const own = normalizeQuestions(settings.questions || []);
  const sent = new Set(answers.map((a) => a.id));
  const waiting = [];
  await inGroups(peopleIn(regs, settings).leaders, 20, async (reg) => {
    if (mainEmail(reg) && !sent.has(await leaderId(event.id, reg))) waiting.push({ id: reg.id, askedAt: settings.asked[reg.id] || '' });
  });
  return {
    event: summary(event, settings, regs, answers),
    settings: { mode: settings.mode, onlyCheckedIn: settings.onlyCheckedIn, certificate: settings.certificate, questions: own.length ? own : null },
    usual,
    answers: answers.map(answerView),
    waiting,
    checkedIn: regs.filter((r) => r.checkedIn).length,
    canEmail: brevoConfigured(),
  };
}

function cleanQuestions(list) {
  const questions = normalizeQuestions(list);
  const empty = questions.find((q) => q.type === 'select' && !q.options.length);
  if (empty) throw httpError(400, `Add the choices for "${empty.label}".`);
  return questions;
}

/** Without an event: the questions asked after every event. An empty list brings the first ones back. */
export async function saveFeedbackSettings({ eventId, settings = {} }) {
  if (!eventId) {
    await setJSON(SETTINGS, { questions: cleanQuestions(settings.questions) });
    return feedbackOverview();
  }
  const event = findEvent(await getContent(), clean(eventId, 120));
  if (!event) throw httpError(404, 'This event was not found. It may have been deleted.');
  const next = { ...(await settingsOf(event.id)), id: event.id };
  if (settings.mode !== undefined) {
    if (!['', 'open', 'closed'].includes(settings.mode)) throw httpError(400, 'Choose when feedback is open.');
    next.mode = settings.mode;
  }
  for (const key of ['onlyCheckedIn', 'certificate']) if (settings[key] !== undefined) next[key] = Boolean(settings[key]);
  if (settings.questions !== undefined) {
    next.questions = settings.questions === null ? null : cleanQuestions(settings.questions);
    if (next.questions && !next.questions.length) throw httpError(400, 'Add at least one question, or use the usual questions.');
  }
  await hset(EVENTS, event.id, next);
  return feedbackOf(event.id);
}

/** Emails some of those who have not answered yet: `ids` are their registrations. */
export async function askForFeedback(req, { eventId, ids }) {
  if (!brevoConfigured()) throw httpError(503, 'Emails are not set up on this server yet. Show the QR code or share the link instead.');
  const content = await getContent();
  const now = await feedbackOf(eventId);
  if (now.event.state !== 'open') throw httpError(400, 'Open the feedback first. Until then the link in the email leads to a closed form.');
  const wanted = new Set((Array.isArray(ids) ? ids : []).map(String));
  if (wanted.size > 50) throw httpError(400, 'Please email up to 50 people at a time.');
  const event = findEvent(content, now.event.id);
  const page = `${siteOrigin(req, content)}${feedbackAddress(event.id)}`;
  const due = now.waiting.filter((w) => wanted.has(w.id));
  const asked = {};
  const failed = [];
  await inGroups(due, 5, async ({ id }) => {
    const reg = await hget(KINDS.fest, id);
    if (!reg) return;
    const email = mainEmail(reg);
    const ok = await sendFeedbackEmail({
      to: email,
      name: nameOn(reg) || 'Student',
      event: event.name,
      link: `${page}#in=${makeToken('feedback', { event: event.id, email: emailsOn(reg)[0] }, LINK_SECONDS)}`,
      teamLink: teammatesOf(reg).length ? `${page}#team=${encodeURIComponent(reg.id)}` : '',
    });
    if (ok) asked[id] = new Date().toISOString();
    else failed.push(nameOn(reg) || id);
  });
  if (Object.keys(asked).length) {
    const settings = await settingsOf(event.id); // read again: the emails took a while
    await hset(EVENTS, event.id, { ...settings, id: event.id, asked: { ...settings.asked, ...asked } });
  }
  return { sent: Object.keys(asked).length, failed, ...(await feedbackOf(event.id)) };
}
