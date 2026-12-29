/**
 * The interview room: one video call for all interviews of a round, which the panel joins once.
 *
 * Candidates never get a link to it. They wait on a page of this website, without any connection to the
 * call, until a moderator admits them. Only then does the server tell their page where the call is and
 * its password. There is at most one candidate in the room, the `active` one, and only their scorecards
 * are open, from the moment they are admitted until the moderator finishes the interview. Then the
 * candidate's page leaves the call and the password changes, while the panel stays where it is. The
 * moderator can also let the candidate leave first, so that the panel can talk about the scores.
 *
 * When a head does not fill in their scorecard, the Chairperson or the Vice Chairperson can. It is saved
 * under the name of whoever did (`isFill`), and only the two chairs and the admin panel are told: nothing
 * that is sent to anybody else may differ because of it. As soon as the head saves theirs, that one counts.
 *
 * Alumni and others who want to ask questions come in as guests, with a link that the admin shares. The
 * link only lets them ask: a moderator lets each of them in, for that day. Guests hear who is in the room
 * and where the call is, and nothing about scorecards, marks or forms.
 *
 * The room is one value, `interview-room:<round>`, that is only ever changed through changeRoom, so two
 * moderators who press Admit at the same moment cannot let in two people:
 *   id        the Meeting ID, the same for the whole round. Each candidate has an Interview ID of their
 *             own (the id of their `interview` record), and every evaluation is saved under that.
 *   room, key where the call is on the video server, and its password; keyAt since when it is that one
 *   active    { interviewId, candidateId, name, visit, state: 'admitted' | 'in' | 'left', joinedAt, jid } or null
 *   pen       { to: personId, at }: who the shared scorecard was handed to (see sharedCardWith)
 *   panel     { personId: [who they are in the call] }, to notice anybody who does not belong there
 *   out       those in the call who must leave it
 *   guestKey  the key in the link for guests, '' while it is off
 *   guests    { guestId: { name, day, jid } }: the guests who were let in, and who they are in the call
 *   refused   the guests who were not let in, or had to leave
 *   heldOn    the last day (dayNumber) somebody was let in, and freeAt since when nobody is in the room
 *   moved     { at, count, days }: the last time interview times changed by themselves, and how many of them to another day
 *   idle      { day, n }: how many interview days in a row passed without the panel
 */
import crypto from 'node:crypto';
import { clean, httpError, makeId } from './http.js';
import { getJSON, hdel, hfind, hget, hset, swapJSON } from './store.js';
import { KINDS } from './records.js';
import { safeEqual } from './memberAuth.js';
import { provenEmails, siteOrigin } from './chat.js';
import { remember, touch, versionOf, whenChanged } from './live.js';
import { brevoConfigured } from './brevo.js';
import { followInterviews } from './interviewFlow.js';
import {
  DRAFTS, WAITING, emailTimes, evaluationId, evaluationsOf, finishInterview, getCandidate, getSettings, giveUpTelling, inTurn, loadBoard, owesFee, ownsRow,
  rearrange, roundKey, saveEvaluation, saveMoves, scheduleMany, scheduleOne, setStatuses, sharedId, startInterview,
} from './interviews.js';
import { aboutCandidate, evaluationView, guestName, ownEvaluation, whoIs } from './panel.js';
import { getRecentContent } from './content.js';
import { SHARED, interviewPanel, isChair, moderatorsOf, openScorecards, scorecards, sharedCardWith, waitClosesAt, waitOpensAt } from '../../src/utils/interviewPanel.js';
import { dayNumber, momentOn } from '../../src/utils/interviewPlan.js';
import { firstPreference, scorecardFor } from '../../src/utils/recruitment.js';

// The page of a waiting candidate asks again every 20 seconds at most
const HERE_MS = 45 * 1000;
// Moderators see who is expected within this time
const AHEAD_MS = 12 * 60 * 60 * 1000;
const secret = () => crypto.randomBytes(9).toString('base64url');
const roomKey = (key) => `interview-room:${key}`;
const isHere = (wait) => Boolean(wait) && Date.now() - wait.seenAt < HERE_MS;

/* ------------------------------------------------------------------ The room */

const newKey = () => ({ key: secret(), keyAt: Date.now() });
const newCall = () => ({ room: `CBIT-IETE-Interviews-${secret()}`, ...newKey(), panel: {}, out: [] });
const newRoom = (key) => ({ id: makeId('ROOM'), round: key, ...newCall(), active: null, createdAt: new Date().toISOString() });

const readRoom = (settings) => getJSON(roomKey(roundKey(settings.round)));

/** `change(room)` gives the new room, or throws to refuse. It runs again when someone else was faster. */
async function changeRoom(settings, change) {
  const key = roundKey(settings.round);
  for (let i = 0; i < 12; i += 1) {
    const now = await getJSON(roomKey(key));
    const next = change(now || newRoom(key));
    if (next === now) return now;
    if (await swapJSON(roomKey(key), next, now?.rev)) {
      touch();
      return next;
    }
  }
  throw httpError(503, 'Too many changes at the same moment. Please try again.');
}

/** These must leave the call, and the password they know is no longer valid. */
const without = (room, jids) => ({ ...room, ...newKey(), out: [...room.out, ...jids].filter(Boolean).slice(-40) });

/** After an interview: the candidate's place is free and they must be gone. */
const withoutCandidate = (room) => ({ ...without(room, [room.active?.jid]), active: null, freeAt: Date.now() });

/* ------------------------------------------------------------------ What everybody's page shows */

const LONG_MS = 5 * 60 * 1000;
let formsKept = { key: '', version: 0, at: 0, answers: new Map() };

/** What the candidates wrote. It hardly ever changes and is a lot, so it is only read again when it did, for a new candidate, or after a while. */
async function answersOf(key, rows) {
  const version = versionOf('forms');
  if (formsKept.key !== key || formsKept.version !== version || Date.now() - formsKept.at > LONG_MS || rows.some((r) => !formsKept.answers.has(r.id))) {
    const forms = await hfind(KINDS.recruitment, 'round', key);
    formsKept = { key, version, at: Date.now(), answers: new Map(forms.map((f) => [f.id, f.answers || []])) };
  }
  return formsKept.answers;
}

/**
 * Everyone in this round who has an interview time, by Interview ID. `turn` says who is in the room: when
 * that changes the list is read again, as another copy of the server may have started or finished it.
 */
let rowsKept = { is: '', get: null };
function rowsOf(key, turn) {
  const is = `${key} ${turn}`;
  if (rowsKept.is !== is) {
    rowsKept = {
      is,
      get: remember('rows', LONG_MS, async () => {
        const rows = await hfind(KINDS.interview, 'round', key);
        const answers = await answersOf(key, rows);
        return new Map(rows.filter((r) => answers.has(r.id)).map((r) => [r.id, { ...r, answers: answers.get(r.id) }]));
      }),
    };
  }
  return rowsKept.get();
}

const look = remember('room', 2000, async () => {
  const settings = await getSettings();
  const key = roundKey(settings.round);
  const room = (await getJSON(roomKey(key))) || (await changeRoom(settings, (r) => r));
  const now = room.active?.interviewId;
  const [rows, waits, evaluations, drafts] = await Promise.all([
    rowsOf(key, `${now} ${room.active?.state}`), hfind(WAITING, 'round', key), now ? evaluationsOf(now) : [], now ? hfind(DRAFTS, 'interviewId', now) : [],
  ]);
  return { settings, room, rows, waits: new Map(waits.map((w) => [w.id, w])), evaluations, drafts };
});

const callOf = ({ settings, room }) => ({ server: settings.callServer, room: room.room, key: room.key });

const summary = (row, settings) => ({
  id: row.candidateId, interviewId: row.id, name: row.customer?.name || 'Candidate', about: aboutCandidate(row),
  slotAt: row.slotAt || '', minutes: row.minutes || settings.minutes,
});

/** What a scorecard asks about the candidate in the room. */
const activeForm = ({ settings, room, rows }, cardId) => scorecardFor(settings.forms, cardId, rows.get(room.active?.interviewId)?.answers);

const holderOf = (panel, settings, room) => sharedCardWith(panel, settings.moderators, room.pen);

const byHeads = (evaluations) => evaluations.filter((e) => !e.isFill);

/**
 * A head's scorecard as the two chairs see it while the head has not saved it: what one of them filled in
 * so far, and whether the head has begun. What the head typed or saved is never shown to them.
 */
function fillOf(now, card) {
  const { evaluations, drafts } = now;
  const asked = activeForm(now, card.id);
  const saved = evaluations.find((e) => e.isFill && e.forTeam === card.id);
  const isStarted = card.people.some((p) => drafts.some((d) => d.id === evaluationId({ id: d.interviewId }, p)));
  return { id: card.id, ...asked, mine: saved ? evaluationView(saved, asked.form) : null, isStarted };
}

/** Every scorecard: whose it is, and whether it is saved for the candidate in the room. `sees`: 'chair', 'admin' or ''. */
function cardsOf(now, panel, sees) {
  const { settings, room, evaluations } = now;
  const open = openScorecards(panel, sees ? evaluations : byHeads(evaluations));
  const toFill = sees === 'chair' ? openScorecards(panel, byHeads(evaluations)) : [];
  return scorecards(panel).map((card) => ({
    team: card.name,
    name: card.id === SHARED.id ? holderOf(panel, settings, room).holder.name : card.people.map((p) => p.name).join(', '),
    saved: !open.some((c) => c.id === card.id),
    ...(card.id !== SHARED.id && toFill.some((c) => c.id === card.id) && { fill: fillOf(now, card) }),
  }));
}

function activeOf(now, panel, sees) {
  const { settings, room, rows, waits } = now;
  if (!room.active) return null;
  const { interviewId, candidateId, name, visit, state, joinedAt = '' } = room.active;
  const row = rows.get(interviewId);
  return {
    ...(row ? summary(row, settings) : { id: candidateId, interviewId, name, about: 'This candidate was deleted in the admin panel.', slotAt: '', minutes: settings.minutes }),
    visit, state, joinedAt, here: isHere(waits.get(interviewId)), cards: cardsOf(now, panel, sees),
  };
}

/** Who comes next: everybody in the waiting room, and the next ones who are not there yet. */
function queueOf({ settings, room, rows, waits }) {
  const now = Date.now();
  const due = [...rows.values()]
    .filter((r) => r.slotAt && r.status === 'scheduled' && r.id !== room.active?.interviewId)
    .map((r) => ({ ...summary(r, settings), here: isHere(waits.get(r.id)) }))
    .filter((q) => q.here || (now < waitClosesAt(q.slotAt, q.minutes) && now > new Date(q.slotAt).getTime() - AHEAD_MS))
    .sort((a, b) => a.slotAt.localeCompare(b.slotAt));
  const absent = due.filter((q) => !q.here).slice(0, 6);
  return due.filter((q) => q.here || absent.includes(q));
}

/** The guests who have their page open, for the moderators: those who ask to come in, and those who are in. */
const guestsOf = ({ room, waits }) =>
  [...waits.values()]
    .filter((w) => w.isGuest && isHere(w) && !room.refused?.includes(w.guestId))
    .sort((a, b) => a.since - b.since)
    .map((w) => ({ id: w.guestId, name: w.name, isIn: Boolean(letInToday(room, w.guestId)) }));

const isModerator = (person, panel, settings) => moderatorsOf(panel, settings.moderators).some((p) => p.id === person.id);

const draftView = (d) => ({ marks: d.marks, comment: d.comment, team: d.team, position: d.position, at: d.at });

/** The shared scorecard, for those who share it: who writes on it now, and what they have typed since it was saved. */
function sharedCard({ settings, room, evaluations, drafts }, panel, person) {
  const { holder, keepers, others } = holderOf(panel, settings, room);
  const draft = drafts.find((d) => d.id === sharedId(d.interviewId));
  const saved = evaluations.find((e) => e.forTeam === SHARED.id);
  const who = ({ id, name, title }) => ({ id, name, title });
  return {
    holder: who(holder),
    others: others.filter((p) => p.id !== holder.id).map(who),
    canTake: holder.id !== person.id && keepers.some((p) => p.id === person.id),
    draft: draft && !(saved && Date.parse(saved.updatedAt) >= draft.at) ? draftView(draft) : null,
  };
}

// Sent to the two chairs only, so that it is not in the page everybody loads
const FILL_NOTE = 'Only the Chairperson, the Vice Chairperson and the admin panel see this, under your name. The head is not told. If the head saves their own before the interview is finished, that one counts instead.';

function panelView(now, panel, person) {
  const moderator = isModerator(person, panel, now.settings);
  const { cards, ...active } = activeOf(now, panel, isChair(person) ? 'chair' : '') || {};
  const asked = now.room.active && activeForm(now, person.cardId);
  return {
    meetingId: now.room.id,
    call: callOf(now),
    out: now.room.out,
    active: now.room.active && { ...active, answers: now.rows.get(active.interviewId)?.answers || [], ...(moderator && { cards }) },
    ...asked, // the form of this person's scorecard for this candidate, and whether it is the general one
    mine: ownEvaluation(now.evaluations, person, asked?.form),
    ...(!person.isHead && { shared: sharedCard(now, panel, person) }),
    moderator,
    ...(isChair(person) && { fillNote: FILL_NOTE }),
    ...(moderator && {
      queue: queueOf(now),
      guests: guestsOf(now),
      known: [...Object.values(now.room.panel).flat(), ...guestJids(now.room), now.room.active?.jid].filter(Boolean),
    }),
  };
}

/** The room as a panel member sees it, once it differs from what their page shows already. */
export async function panelRoom(req, res, seen, inside) {
  const { person, emails } = await whoIs(req, { recent: true });
  if (!person) throw httpError(emails.length ? 403 : 401, 'This room is for the interview panel. Candidates join from their own dashboard.');
  followNowAndThen();
  return whenChanged(res, seen, async () => {
    const [now, content] = await Promise.all([look(), getRecentContent()]);
    const view = panelView(now, interviewPanel(content), person);
    if (inside && view.moderator) atDesk();
    return view;
  });
}

/** The same for the admin panel, without the call. */
export async function roomForAdmin() {
  followNowAndThen();
  const [now, content] = await Promise.all([look(), getRecentContent()]);
  const panel = interviewPanel(content);
  return {
    meetingId: now.room.id,
    active: activeOf(now, panel, 'admin'),
    queue: queueOf(now),
    guestKey: now.room.guestKey || '',
    guests: guestsOf(now),
    moderators: moderatorsOf(panel, now.settings.moderators).map((p) => p.id),
    times: { moved: now.room.moved || null, paused: isPaused(now.room) },
  };
}

/* ------------------------------------------------------------------ The candidate */

/** The signed-in student's own interview. Knowing somebody else's link does not help. */
async function ownInterview(req, id) {
  const emails = await provenEmails(req);
  if (!emails.length) throw httpError(401, 'Please sign in to join your interview.');
  const settings = await getSettings();
  const row = await getCandidate(settings, clean(id, 80)).catch((err) => {
    if (err.status < 500) return null;
    throw err;
  });
  if (!row || !emails.some((e) => ownsRow(row, e))) throw httpError(404, 'This interview was not found for the email you are signed in with.');
  return { settings, row };
}

/** 'early' | 'open' | 'waiting' | 'admitted' | 'finished' | 'missed' | 'over' | 'none' */
function candidateView(now, interviewId, here) {
  const { settings, room, rows } = now;
  const row = rows.get(interviewId);
  if (!row) return { state: 'none' };
  const { name, slotAt, minutes } = summary(row, settings);
  const about = { name, slotAt, minutes };
  const { active } = room;
  if (active?.interviewId === interviewId && active.state !== 'left') return { ...about, state: 'admitted', ...(here && { visit: active.visit, call: callOf(now) }) };
  if (active?.interviewId === interviewId || row.status === 'done') return { ...about, state: 'finished' };
  if (row.status === 'no_show') return { ...about, state: 'missed' };
  if (!slotAt || row.status !== 'scheduled') return { state: 'none' };
  const opens = waitOpensAt(slotAt, [...rows.values()]);
  const opensAt = new Date(opens).toISOString();
  if (Date.now() < opens) return { ...about, opensAt, state: 'early' };
  if (Date.now() > waitClosesAt(slotAt, minutes)) return { ...about, state: 'over' };
  return { ...about, opensAt, state: here ? 'waiting' : 'open' };
}

/**
 * The waiting room. With `here` the candidate is in it, and the moderators see them. Their page keeps
 * asking, also during the interview, and hears at once when they are admitted or the interview is over.
 */
export async function waitingRoom(req, res, { id, here, page, seen }) {
  const { row } = await ownInterview(req, id);
  const inside = here === true;
  // Whoever is in the room already stays there
  if ((await look()).room.active?.interviewId !== row.id && (await owesFee(row.candidateId))) {
    throw httpError(403, 'Please pay the rest of your membership fee in the Student Portal first. You can join your interview after that.');
  }
  if (inside && ['open', 'admitted'].includes(candidateView(await look(), row.id, false).state)) {
    const before = await hget(WAITING, row.id);
    const known = isHere(before);
    const now = Date.now();
    await hset(WAITING, row.id, {
      id: row.id, kind: 'interview_wait', round: row.round, candidateId: row.candidateId, page: clean(page, 40),
      since: known ? before.since : now, seenAt: now, createdAt: known ? before.createdAt : new Date(now).toISOString(),
    });
    if (!known) {
      touch();
      followTimes(); // their turn may be sooner now that they are here
    }
  }
  return whenChanged(res, seen, async () => candidateView(await look(), row.id, inside));
}

/** The candidate closed the page. `page` tells it from the same page opened again a moment later. */
export async function leaveWaitingRoom(req, { id, page }) {
  const { row } = await ownInterview(req, id);
  const wait = await hget(WAITING, row.id);
  if (wait && wait.page === clean(page, 40)) {
    await hdel(WAITING, row.id);
    touch();
  }
  return { ok: true };
}

const inCall = (jid) => (/^[\w-]{4,60}$/.test(String(jid || '')) ? String(jid) : '');

/** The admitted candidate is in the call. */
export async function candidateJoined(req, { id, visit, jid }) {
  const { settings, row } = await ownInterview(req, id);
  const me = inCall(jid);
  const admitted = (room) => {
    if (room?.active?.interviewId !== row.id || room.active.visit !== visit || room.active.state === 'left') throw httpError(409, 'The panel has not let you in yet.');
    return room.active;
  };
  admitted(await readRoom(settings));
  if (!row.startedAt) await startInterview(row);
  await changeRoom(settings, (room) => {
    const active = admitted(room);
    return {
      ...room,
      active: { ...active, state: 'in', joinedAt: active.joinedAt || new Date().toISOString(), jid: me },
      // After a dropped connection the call may still show them a second time
      out: active.jid && active.jid !== me ? [...room.out, active.jid].slice(-20) : room.out,
    };
  });
  return { ok: true };
}

/* ------------------------------------------------------------------ Guests */

// Everyone in the call is one more picture on each laptop
const MAX_GUESTS = 10;

/** A guest's page makes up its own id and is the only one who knows it, apart from the moderators. */
const guestIdOf = (id) => {
  if (!/^[\w-]{20,40}$/.test(String(id || ''))) throw httpError(400, 'Please open the link again.');
  return String(id);
};
const guestWait = (id) => `guest-${id}`;

const isLink = (room, key) => Boolean(room?.guestKey) && safeEqual(room.guestKey, clean(key, 100));

/** Whoever comes back on another day has to ask again. */
function letInToday(room, id) {
  const guest = room.guests && Object.hasOwn(room.guests, id) ? room.guests[id] : null;
  return guest?.day === dayNumber(Date.now()) ? guest : null;
}

const guestJids = (room) => Object.values(room.guests || {}).map((g) => g.jid);

/** 'off' | 'candidate' | 'refused' | 'open' | 'back' (may go in again) | 'full' | 'waiting' | 'in' */
function guestView(now, { key, id, here, emails }) {
  const { room, rows } = now;
  if (!isLink(room, key)) return { state: 'off' };
  // Nobody who is interviewed in this round may listen to the others
  if ([...rows.values()].some((r) => emails.some((e) => ownsRow(r, e)))) return { state: 'candidate' };
  if (room.refused?.includes(id)) return { state: 'refused' };
  const guest = letInToday(room, id);
  if (!here) return guest ? { state: 'back', name: guest.name } : { state: 'open' };
  if (!guest) return { state: guestsOf(now).filter((g) => g.id !== id).length < MAX_GUESTS ? 'waiting' : 'full' };
  return { state: 'in', name: guest.name, call: callOf(now), active: room.active && { name: room.active.name, state: room.active.state } };
}

/** The page behind the link for guests. With `here` they ask to come in, and it hears at once when they are let in. */
export async function guestRoom(req, res, { key, id, name, here, page, seen }) {
  const me = { key, id: guestIdOf(id), here: here === true, emails: await provenEmails(req) };
  if (['waiting', 'in'].includes(guestView(await look(), me).state)) {
    const settings = await getSettings();
    const before = await hget(WAITING, guestWait(me.id));
    const known = isHere(before);
    const now = Date.now();
    await hset(WAITING, guestWait(me.id), {
      id: guestWait(me.id), kind: 'interview_wait', round: roundKey(settings.round), isGuest: true, guestId: me.id,
      name: known ? before.name : guestName(name), page: clean(page, 40), since: known ? before.since : now, seenAt: now,
      createdAt: known ? before.createdAt : new Date(now).toISOString(),
    });
    if (!known) touch();
  }
  return whenChanged(res, seen, async () => guestView(await look(), me));
}

/** The guest closed the page, or went back to the camera check. */
export async function guestLeft(req, { id, page }) {
  const wait = await hget(WAITING, guestWait(guestIdOf(id)));
  if (wait && wait.page === clean(page, 40)) {
    await hdel(WAITING, wait.id);
    touch();
  }
  return { ok: true };
}

/** Remembers who this guest is in the call, so that they do not look like a stranger there. */
export async function guestJoined(req, { key, id, jid }) {
  const guestId = guestIdOf(id);
  const me = inCall(jid);
  await inTurn(async () => changeRoom(await getSettings(), (room) => {
    const guest = isLink(room, key) && letInToday(room, guestId);
    if (!guest) throw httpError(409, 'The panel has not let you in yet.');
    if (!me || guest.jid === me) return room;
    // After a reload the call may still show them a second time
    return { ...room, guests: { ...room.guests, [guestId]: { ...guest, jid: me } }, out: [...room.out, guest.jid].filter(Boolean).slice(-40) };
  }));
  return { ok: true };
}

export async function letGuestIn(req, { id }) {
  const { settings } = await moderator(req);
  const guestId = guestIdOf(id);
  const wait = await hget(WAITING, guestWait(guestId));
  if (!isHere(wait)) throw httpError(409, 'This guest is not there any more.');
  await inTurn(() => changeRoom(settings, (room) => {
    if (!room.guestKey || room.refused?.includes(guestId)) throw httpError(409, `${wait.name} cannot come in any more. They have to ask again.`);
    if (letInToday(room, guestId)) return room;
    const today = Object.entries(room.guests || {}).filter(([other]) => letInToday(room, other));
    return { ...room, guests: { ...Object.fromEntries(today), [guestId]: { name: wait.name, day: dayNumber(Date.now()), jid: '' } } };
  }));
  return { ok: true };
}

/** For a guest who asks to come in, and for one who is in the call. They can only come back by asking again. */
export async function sendGuestOut(req, { id }) {
  const { settings } = await moderator(req);
  const guestId = guestIdOf(id);
  await inTurn(() => changeRoom(settings, (room) => {
    const { [guestId]: gone, ...guests } = room.guests || {};
    return { ...(gone ? without(room, [gone.jid]) : room), guests, refused: [...(room.refused || []), guestId].slice(-50) };
  }));
  await hdel(WAITING, guestWait(guestId));
  touch();
  return { ok: true };
}

/** The admin turns the link for guests on or off. Turned off, it never works again, and the guests leave the call. */
export async function setGuestLink(settings, { on }) {
  await inTurn(() => changeRoom(settings, (room) => {
    if (on) return room.guestKey ? room : { ...room, guestKey: secret(), guests: {}, refused: [] };
    if (!room.guestKey) return room;
    return { ...without(room, guestJids(room)), guestKey: '', guests: {}, refused: [] };
  }));
  if (on) return;
  const guests = (await hfind(WAITING, 'round', roundKey(settings.round))).filter((w) => w.isGuest);
  await Promise.all(guests.map((w) => hdel(WAITING, w.id)));
  touch();
}

/* ------------------------------------------------------------------ The panel */

async function panelMember(req) {
  const { person, panel, emails } = await whoIs(req);
  if (!person) throw httpError(emails.length ? 403 : 401, 'Please sign in to the interview panel.');
  return { person, panel, settings: await getSettings() };
}

async function moderator(req) {
  const me = await panelMember(req);
  if (!isModerator(me.person, me.panel, me.settings)) {
    throw httpError(403, `Only the moderator can do this: ${moderatorsOf(me.panel, me.settings.moderators).map((p) => p.name).join(' or ')}.`);
  }
  return me;
}

/** Remembers who this panel member is in the call, so that anybody unknown there stands out. */
export async function panelJoined(req, { jid }) {
  const { person, settings } = await panelMember(req);
  const me = inCall(jid);
  if (me) {
    await inTurn(() => changeRoom(settings, (room) => {
      const mine = room.panel[person.id] || [];
      return mine.includes(me) ? room : { ...room, panel: { ...room.panel, [person.id]: [me, ...mine].slice(0, 3) } };
    }));
  }
  return { ok: true };
}

/** Lets one candidate from the waiting room into the call. From now on theirs are the scorecards that are open. */
export async function admit(req, { id }) {
  const { person, settings } = await moderator(req);
  return inTurn(async () => {
    const row = await getCandidate(settings, clean(id, 80));
    const name = row.customer?.name || 'This candidate';
    if (row.status !== 'scheduled' || !row.slotAt) throw httpError(409, `${name} has no interview to join. Check their status in the admin panel.`);
    if (!isHere(await hget(WAITING, row.id))) throw httpError(409, `${name} is not in the waiting room any more.`);
    await changeRoom(settings, (room) => {
      if (room.active?.interviewId === row.id) throw httpError(409, `${name} was admitted already.`);
      if (room.active) throw httpError(409, `${room.active.name} is in the room. Finish that interview first.`);
      return {
        ...room,
        heldOn: dayNumber(Date.now()),
        idle: null,
        active: { interviewId: row.id, candidateId: row.candidateId, name, visit: secret(), state: 'admitted', admittedAt: new Date().toISOString(), admittedBy: person.name },
      };
    });
    if (!row.startedAt) await startInterview(row);
    followTimes();
    return { ok: true };
  });
}

function mustBeActive(room, interviewId) {
  if (!room?.active || room.active.interviewId !== String(interviewId || '')) throw httpError(409, 'This interview is not going on any more.');
  return room.active;
}

/** The candidate can go, and the panel talks about the scores without them. All scorecards stay open until Finish. */
export async function letLeave(req, { interviewId }) {
  const { settings } = await moderator(req);
  await inTurn(() => changeRoom(settings, (room) => {
    const active = mustBeActive(room, interviewId);
    if (active.state !== 'in') throw httpError(409, `${active.name} is not in the call.`);
    return { ...withoutCandidate(room), active: { ...active, state: 'left', jid: '' } };
  }));
  followTimes();
  return { ok: true };
}

/** The interview is over: every scorecard is saved, the candidate leaves and the panel stays. */
export async function finish(req, { interviewId }) {
  const { person, panel, settings } = await moderator(req);
  return inTurn(async () => {
    const active = mustBeActive(await readRoom(settings), interviewId);
    if (active.state === 'admitted') throw httpError(409, `${active.name} has not joined yet, so there is nothing to finish.`);
    const row = await getCandidate(settings, active.candidateId);
    const missing = openScorecards(panel, isChair(person) ? row.evaluations : byHeads(row.evaluations)).map((c) => c.name);
    if (missing.length) throw httpError(409, `Not saved yet: ${missing.join(', ')}. Every scorecard has to be saved first.`);
    await finishInterview(row, person.name);
    await changeRoom(settings, (room) => {
      mustBeActive(room, interviewId);
      return withoutCandidate(room);
    });
    await clearUp(row.id);
    followTimes();
    return { ok: true };
  });
}

/** Nobody waits for this interview or fills in its form any more. */
async function clearUp(interviewId) {
  await Promise.all([hdel(WAITING, interviewId), ...(await hfind(DRAFTS, 'interviewId', interviewId)).map((d) => hdel(DRAFTS, d.id))]);
  touch();
}

/** The admin changes how it stands with interviews by hand. Whoever is in the room then has to leave it. */
export function setStatusAsAdmin(settings, body) {
  return inTurn(async () => {
    const changed = new Set((await setStatuses(settings, body)).map((row) => row.id));
    if (body.ebStatus !== undefined) return;
    const isChanged = (room) => changed.has(room?.active?.interviewId);
    if (isChanged(await readRoom(settings))) await changeRoom(settings, (room) => (isChanged(room) ? withoutCandidate(room) : room));
    if (body.status === 'done') for (const id of changed) await clearUp(id);
    followTimes();
  });
}

/** The admin sets times. Then they follow the interviews again, also when that was paused. */
const setTimes = (settings, set) => inTurn(async () => {
  const room = await readRoom(settings);
  await set(room?.active?.interviewId);
  if (room?.idle) await changeRoom(settings, (now) => ({ ...now, idle: null }));
});

/** One student gets a time, or many at once. Nobody in the room is moved. */
export const scheduleAsAdmin = (settings, body) =>
  setTimes(settings, (inside) => (Array.isArray(body.ids) ? scheduleMany(settings, body, inside) : scheduleOne(settings, body)));

/** The admin gives many interviews other times. Whoever is in the room keeps theirs. */
export const rearrangeAsAdmin = (settings, body) => setTimes(settings, (inside) => rearrange(settings, body, inside));

/* ------------------------------------------------------------------ Times follow the interviews */

// After so many interview days in a row without the panel, times wait for the admin or for the next interview
const IDLE_DAYS = 2;
const isPaused = (room) => (room.idle?.n || 0) >= IDLE_DAYS && room.idle.day < dayNumber(Date.now()) && !sitsThere();

// Since when a moderator has the room open, and when their page asked last
let desk = { since: 0, seenAt: 0 };
function atDesk() {
  const now = Date.now();
  desk = { since: now - desk.seenAt < HERE_MS ? desk.since : now, seenAt: now };
}

const sitsThere = () => Date.now() - desk.seenAt < HERE_MS;

/** What interviewFlow.js says about these rows at this moment. */
function flowOf(rows, { settings, room, waits }) {
  const { active } = room;
  const now = active && rows.find((r) => r.id === active.interviewId);
  return followInterviews({
    line: rows.filter((r) => r.recruitment && r.slotAt && r.status === 'scheduled' && r.id !== active?.interviewId),
    active: active && { startedAt: active.joinedAt || active.admittedAt, minutes: now?.minutes || settings.minutes, hasLeft: active.state === 'left' },
    freeSince: !active && sitsThere() ? Math.max(desk.since, room.freeAt || 0) : 0,
    isHere: (r) => isHere(waits.get(r.id)),
    held: room.heldOn === dayNumber(Date.now()),
    canTell: (r) => brevoConfigured() && Boolean(r.notifiedAt || r.toTell),
    windowOf: (r) => settings.byTeam && settings.teamTimes.find((t) => t.team === firstPreference(r)),
    day: settings,
  });
}

/** Gives every interview that is still to come the time it can really have now. */
async function moveTimes() {
  const seen = await look();
  if (!seen.settings.autoTimes || isPaused(seen.room)) return;
  const isNeeded = ({ moves, missed }) => moves.size > 0 || Boolean(missed);
  // The rows that are in memory tell whether it is worth reading everything
  if (!isNeeded(flowOf([...seen.rows.values()].map((r) => ({ ...r, recruitment: { answers: r.answers } })), seen))) return;
  await inTurn(async () => {
    const settings = await getSettings();
    const room = await readRoom(settings);
    if (!room || !settings.autoTimes) return;
    const flow = flowOf(await loadBoard(settings), { settings, room, waits: seen.waits });
    if (!isNeeded(flow)) return;
    const moves = [...flow.moves].map(([row, at]) => ({ from: dayNumber(row.slotAt), to: dayNumber(at) }));
    await saveMoves(flow);
    // A day that passed without the panel
    const lost = Math.max(0, ...moves.filter((m) => m.to > m.from && m.from <= dayNumber(Date.now())).map((m) => m.from));
    const isIdle = lost > 0 && room.heldOn !== lost && !room.active && !sitsThere();
    await changeRoom(settings, (r) => ({
      ...r,
      ...(moves.length > 0 && { moved: { at: new Date().toISOString(), count: moves.length, days: moves.filter((m) => m.to !== m.from).length } }),
      ...(isIdle && r.idle?.day !== lost && { idle: { day: lost, n: (r.idle?.n || 0) + 1 } }),
    }));
  });
}

// interview and time → how often its email was tried, and when
const tries = new Map();
const TRIES = 3;

/**
 * Emails those whose time changed by itself. Whoever comes today, or should have, is told at once. The
 * others get one email when the interviews of today are over, as their time may change again until then.
 */
async function tellMoved() {
  const { settings, room, rows } = await look();
  const all = [...rows.values()].filter((r) => r.status === 'scheduled' && r.slotAt);
  if (!brevoConfigured() || !all.some((r) => r.toTell)) return;
  const now = Date.now();
  const isToday = (time) => Boolean(time) && dayNumber(time) === dayNumber(now);
  const isGoingOn = now < momentOn(dayNumber(now), settings.dayEnd) && (Boolean(room.active) || all.some((r) => isToday(r.slotAt)));
  const tryOf = (r) => tries.get(`${r.id} ${r.slotAt}`) || { n: 0, at: 0 };
  const due = all.filter((r) => r.toTell && (!isGoingOn || isToday(r.slotAt) || isToday(r.notifiedSlot)) && now - tryOf(r).at > tryOf(r).n * 5 * 60 * 1000);
  const [lost, next] = [due.filter((r) => tryOf(r).n >= TRIES), due.filter((r) => tryOf(r).n < TRIES)];
  for (const row of lost) await giveUpTelling(row.id);
  if (!next.length) return;
  next.forEach((r) => tries.set(`${r.id} ${r.slotAt}`, { n: tryOf(r).n + 1, at: now }));
  await emailTimes(settings, next.map((r) => r.candidateId), `${siteOrigin({ headers: {} }, await getRecentContent())}/login`);
}

let following = null;
let again = false;

/**
 * Lets the times follow the interviews. It runs after everything that happens in the room, and every
 * minute, because time passes too. Nobody has to wait for it, and one that is asked for meanwhile comes next.
 */
export function followTimes() {
  if (following) {
    again = true;
    return following;
  }
  following = (async () => {
    do {
      again = false;
      try {
        await moveTimes();
        await tellMoved();
      } catch (err) {
        console.error('[interview times]', err);
      }
    } while (again);
    following = null;
  })();
  return following;
}

/** The same while somebody looks at the room, for a server without a timer of its own. */
let lookedAt = 0;
function followNowAndThen() {
  if (Date.now() - lookedAt < 60 * 1000) return;
  lookedAt = Date.now();
  followTimes();
}

/** For a candidate who never came in, or lost the connection: back to the waiting room. Saved marks stay. */
export async function sendBack(req, { interviewId }) {
  const { settings } = await moderator(req);
  await inTurn(() => changeRoom(settings, (room) => {
    mustBeActive(room, interviewId);
    return withoutCandidate(room);
  }));
  followTimes();
  return { ok: true };
}

/** When the call does not work for anybody: a new one, and every open page moves there by itself. */
export async function renewCall(req) {
  const { settings } = await moderator(req);
  await inTurn(() => changeRoom(settings, (room) => ({
    ...room,
    ...newCall(),
    active: room.active && { ...room.active, jid: '' },
    guests: Object.fromEntries(Object.entries(room.guests || {}).map(([id, guest]) => [id, { ...guest, jid: '' }])),
  })));
  return { ok: true };
}

// So long the pages of the panel may take to give the call a new password
const KEY_SETTLES_MS = 8000;

/**
 * The call has another password than this page: somebody on the panel with a slow connection may have set an
 * older one late. With a new one, which all pages of the panel then set, everybody has the same again.
 */
export async function passwordRefused(req, { id, visit, key }) {
  const settings = await getSettings();
  let mayBeIn = () => true;
  if (visit) {
    const { row } = await ownInterview(req, id);
    mayBeIn = ({ active }) => active?.interviewId === row.id && active.visit === visit && active.state !== 'left';
  } else if (key) {
    const guestId = guestIdOf(id);
    mayBeIn = (room) => isLink(room, key) && letInToday(room, guestId);
  } else await panelMember(req);
  await inTurn(() => changeRoom(settings, (room) => {
    if (!mayBeIn(room)) throw httpError(409, 'The panel has not let you in yet.');
    return Date.now() - (room.keyAt || 0) < KEY_SETTLES_MS ? room : { ...room, ...newKey() };
  }));
  return { ok: true };
}

/* ------------------------------------------------------------------ Evaluations */

/** Whose scorecard this is about: their own, or (`card`) that of a head, which only the two chairs can fill in. */
function writerOf({ person, panel }, card) {
  if (!card || card === person.cardId) return person;
  const other = isChair(person) && scorecards(panel).find((c) => c.id === card && c.id !== SHARED.id);
  if (!other) throw httpError(403, 'This is not your scorecard.');
  return { ...person, cardId: other.id, card: other.name, isFill: true };
}

/**
 * Marks are only taken for the candidate whose interview is going on at this moment, and on the shared
 * scorecard only from the one person who has it.
 */
async function openInterview({ person, panel, settings }, interviewId) {
  const room = await readRoom(settings);
  const active = room?.active;
  if (!active || active.interviewId !== String(interviewId || '')) {
    throw httpError(409, `This interview is not open for marks${active ? `, because ${active.name} is in the room now` : ''}. Nothing was changed.`);
  }
  if (person.cardId === SHARED.id) {
    const { holder } = holderOf(panel, settings, room);
    if (holder.id !== person.id) throw httpError(403, `${holder.name} is filling in this scorecard now. Only one person can at a time, and they can hand it to you.`);
  }
  return active;
}

/** The scorecard of the candidate in the room. Who is signed in decides which one it is. */
export async function evaluate(req, body) {
  const me = await panelMember(req);
  const { settings } = me;
  const person = writerOf(me, body.card);
  return inTurn(async () => {
    const active = await openInterview({ ...me, person }, body.interviewId);
    const saved = await saveEvaluation(settings, person, { ...body, id: active.candidateId });
    await hdel(DRAFTS, saved.id);
    return { mine: evaluationView(saved) };
  });
}

/** What was typed so far, so it is still there after a crash or on another device. Those who share a scorecard see it at once. */
export async function keepDraft(req, body) {
  const me = await panelMember(req);
  const { settings } = me;
  const person = writerOf(me, body.card);
  const keep = async () => {
    const active = await openInterview({ ...me, person }, body.interviewId);
    const { form } = scorecardFor(settings.forms, person.cardId, (await look()).rows.get(active.interviewId)?.answers);
    const marks = Object.fromEntries(
      form.map((q) => [q.id, clean(body.marks?.[q.id], 6)]).filter(([, mark]) => mark !== '')
    );
    const id = evaluationId({ id: active.interviewId }, person);
    await hset(DRAFTS, id, {
      id, kind: 'evaluation_draft', interviewId: active.interviewId, candidateId: active.candidateId, round: roundKey(settings.round),
      marks, comment: clean(body.comment, 600), team: clean(body.team, 60), position: clean(body.position, 60), at: Date.now(),
    });
  };
  if (person.cardId !== SHARED.id) await keep();
  else {
    // In turn, so that nothing arrives after the scorecard was handed on
    await inTurn(keep);
    touch();
  }
  return { ok: true };
}

export async function readDraft(req, interviewId, card) {
  const person = writerOf(await panelMember(req), card);
  const draft = await hget(DRAFTS, evaluationId({ id: clean(interviewId, 160) }, person));
  return { draft: draft && draftView(draft) };
}

/** Hands the shared scorecard to someone else. Only whoever has it can, but its keepers can take it back. */
export async function handOver(req, { to }) {
  const { person, panel, settings } = await panelMember(req);
  await inTurn(() => changeRoom(settings, (room) => {
    const { holder, keepers, others } = holderOf(panel, settings, room);
    const next = others.find((p) => p.id === to);
    if (!next) throw httpError(400, 'Choose someone on the panel who is not a team head.');
    if (holder.id !== person.id && !(next.id === person.id && keepers.some((p) => p.id === person.id))) {
      throw httpError(403, `Only ${holder.name} can hand over the scorecard now.`);
    }
    return { ...room, pen: { to: next.id, at: Date.now() } };
  }));
  return { ok: true };
}
