/**
 * The interview room: one video call for all interviews of a round, which the panel joins once.
 *
 * Candidates never get a link to it. They wait on a page of this website, without any connection to the
 * call, until a moderator admits them. Only then does the server tell their page where the call is and
 * its password. There is at most one candidate in the room, the `active` one, and only their interview
 * can be evaluated. When the moderator finishes it, the candidate's page leaves the call and the
 * password changes, while the panel stays where it is.
 *
 * The room is one value, `interview-room:<round>`, that is only ever changed through changeRoom, so two
 * moderators who press Admit at the same moment cannot let in two people:
 *   id        the Meeting ID, the same for the whole round. Each candidate has an Interview ID of their
 *             own (the id of their `interview` record), and every evaluation is saved under that.
 *   room, key where the call is on the video server, and its password
 *   active    { interviewId, candidateId, name, visit, state: 'admitted' | 'in', joinedAt, jid } or null
 *   panel     { personId: [who they are in the call] }, to notice anybody who does not belong there
 *   out       those in the call who must leave it
 */
import crypto from 'node:crypto';
import { clean, httpError, makeId } from './http.js';
import { getJSON, hdel, hfind, hget, hset, swapJSON } from './store.js';
import { KINDS } from './records.js';
import { provenEmails } from './chat.js';
import { remember, touch, whenChanged } from './live.js';
import {
  DRAFTS, WAITING, evaluationId, evaluationsOf, finishInterview, getCandidate, getSettings, ownsRow, roundKey, saveEvaluation,
  setStatuses, startInterview,
} from './interviews.js';
import { aboutCandidate, evaluationView, whoIs } from './panel.js';
import { getRecentContent } from './content.js';
import { headsToEvaluate, interviewPanel, moderatorsOf, teamName, waitClosesAt, waitOpensAt } from '../../src/utils/interviewPanel.js';

// The page of a waiting candidate asks again every 20 seconds at most
const HERE_MS = 45 * 1000;
const secret = () => crypto.randomBytes(9).toString('base64url');
const roomKey = (key) => `interview-room:${key}`;
const isHere = (wait) => Boolean(wait) && Date.now() - wait.seenAt < HERE_MS;

/* ------------------------------------------------------------------ The room */

const newCall = () => ({ room: `CBIT-IETE-Interviews-${secret()}`, key: secret(), panel: {}, out: [] });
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

/** What decides about marks and candidates happens one after the other, so nothing slips in between. */
let last = Promise.resolve();
function inTurn(work) {
  const mine = last.then(work);
  last = mine.catch(() => {});
  return mine;
}

/** After an interview: the candidate's place is free, their password is no longer valid and they must be gone. */
const withoutCandidate = (room) => ({
  ...room, active: null, key: secret(), out: [...room.out, room.active?.jid].filter(Boolean).slice(-20),
});

/* ------------------------------------------------------------------ What everybody's page shows */

const LONG_MS = 5 * 60 * 1000;
let formsKept = { key: '', at: 0, answers: new Map() };

/** What the candidates wrote. It hardly ever changes and is a lot, so it is only read again for a new candidate, or after a while. */
async function answersOf(key, rows) {
  if (formsKept.key !== key || Date.now() - formsKept.at > LONG_MS || rows.some((r) => !formsKept.answers.has(r.id))) {
    const forms = await hfind(KINDS.recruitment, 'round', key);
    formsKept = { key, at: Date.now(), answers: new Map(forms.map((f) => [f.id, f.answers || []])) };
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
  const [rows, waits] = await Promise.all([rowsOf(key, `${room.active?.interviewId} ${room.active?.state}`), hfind(WAITING, 'round', key)]);
  return {
    settings, room, rows,
    waits: new Map(waits.map((w) => [w.id, w])),
    evaluations: room.active ? await evaluationsOf(room.active.interviewId) : [],
  };
});

const callOf = ({ settings, room }) => ({ server: settings.callServer, room: room.room, key: room.key });

const summary = (row, settings) => ({
  id: row.candidateId, interviewId: row.id, name: row.customer?.name || 'Candidate', about: aboutCandidate(row),
  slotAt: row.slotAt || '', minutes: row.minutes || settings.minutes,
});

/** For every team with a head: whether the evaluation of the candidate in the room is saved. */
function headsOf(panel, evaluations) {
  const heads = panel.filter((p) => p.isHead);
  return [...new Set(heads.map((p) => p.teamId))].map((teamId) => ({
    team: teamName(teamId),
    name: heads.filter((p) => p.teamId === teamId).map((p) => p.name).join(', '),
    saved: evaluations.some((e) => e.forTeam === teamId),
  }));
}

function activeOf({ settings, room, rows, waits, evaluations }, panel) {
  if (!room.active) return null;
  const { interviewId, candidateId, name, visit, state, joinedAt = '' } = room.active;
  const row = rows.get(interviewId);
  return {
    ...(row ? summary(row, settings) : { id: candidateId, interviewId, name, about: 'This candidate was deleted in the admin panel.', slotAt: '', minutes: settings.minutes }),
    visit, state, joinedAt, here: isHere(waits.get(interviewId)), heads: headsOf(panel, evaluations),
  };
}

/** Who comes next: everybody in the waiting room, and the next ones who are not there yet. */
function queueOf({ settings, room, rows, waits }) {
  const now = Date.now();
  const due = [...rows.values()]
    .filter((r) => r.slotAt && r.status === 'scheduled' && r.id !== room.active?.interviewId)
    .map((r) => ({ ...summary(r, settings), here: isHere(waits.get(r.id)) }))
    .filter((q) => q.here || (now < waitClosesAt(q.slotAt, q.minutes) && now > waitOpensAt(q.slotAt) - 12 * 60 * 60000))
    .sort((a, b) => a.slotAt.localeCompare(b.slotAt));
  const absent = due.filter((q) => !q.here).slice(0, 6);
  return due.filter((q) => q.here || absent.includes(q));
}

const isModerator = (person, panel, settings) => moderatorsOf(panel, settings.moderators).some((p) => p.id === person.id);

function panelView(now, panel, person) {
  const moderator = isModerator(person, panel, now.settings);
  const { heads, ...active } = activeOf(now, panel) || {};
  const own = person.isHead && now.evaluations.find((e) => e.personId === person.id && e.forTeam === person.teamId);
  return {
    meetingId: now.room.id,
    call: callOf(now),
    out: now.room.out,
    active: now.room.active && { ...active, answers: now.rows.get(active.interviewId)?.answers || [], ...(moderator && { heads }) },
    mine: own ? evaluationView(own) : null,
    moderator,
    ...(moderator && { queue: queueOf(now), known: [...Object.values(now.room.panel).flat(), now.room.active?.jid].filter(Boolean) }),
  };
}

/** The room as a panel member sees it, once it differs from what their page shows already. */
export async function panelRoom(req, res, seen) {
  const { person, emails } = await whoIs(req, { recent: true });
  if (!person) throw httpError(emails.length ? 403 : 401, 'This room is for the interview panel. Candidates join from their own dashboard.');
  return whenChanged(res, seen, async () => panelView(await look(), interviewPanel(await getRecentContent()), person));
}

/** The same for the admin panel, without the call. */
export async function roomForAdmin() {
  const [now, content] = await Promise.all([look(), getRecentContent()]);
  const panel = interviewPanel(content);
  return {
    meetingId: now.room.id,
    active: activeOf(now, panel),
    queue: queueOf(now),
    moderators: moderatorsOf(panel, now.settings.moderators).map((p) => p.id),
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
  if (room.active?.interviewId === interviewId) return { ...about, state: 'admitted', ...(here && { visit: room.active.visit, call: callOf(now) }) };
  if (row.status === 'done') return { ...about, state: 'finished' };
  if (row.status === 'no_show') return { ...about, state: 'missed' };
  if (!slotAt || row.status !== 'scheduled') return { state: 'none' };
  if (Date.now() < waitOpensAt(slotAt)) return { ...about, state: 'early', opensAt: new Date(waitOpensAt(slotAt)).toISOString() };
  if (Date.now() > waitClosesAt(slotAt, minutes)) return { ...about, state: 'over' };
  return { ...about, state: here ? 'waiting' : 'open' };
}

/**
 * The waiting room. With `here` the candidate is in it, and the moderators see them. Their page keeps
 * asking, also during the interview, and hears at once when they are admitted or the interview is over.
 */
export async function waitingRoom(req, res, { id, here, page, seen }) {
  const { row } = await ownInterview(req, id);
  const inside = here === true;
  if (inside && ['open', 'admitted'].includes(candidateView(await look(), row.id, false).state)) {
    const before = await hget(WAITING, row.id);
    const known = isHere(before);
    const now = Date.now();
    await hset(WAITING, row.id, {
      id: row.id, kind: 'interview_wait', round: row.round, candidateId: row.candidateId, page: clean(page, 40),
      since: known ? before.since : now, seenAt: now, createdAt: known ? before.createdAt : new Date(now).toISOString(),
    });
    if (!known) touch();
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

/** The admitted candidate is in the call. From now on theirs is the interview that is evaluated. */
export async function candidateJoined(req, { id, visit, jid }) {
  const { settings, row } = await ownInterview(req, id);
  const me = inCall(jid);
  const admitted = (room) => {
    if (room?.active?.interviewId !== row.id || room.active.visit !== visit) throw httpError(409, 'The panel has not let you in yet.');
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

/** Lets one candidate from the waiting room into the call. */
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
        active: { interviewId: row.id, candidateId: row.candidateId, name, visit: secret(), state: 'admitted', admittedAt: new Date().toISOString(), admittedBy: person.name },
      };
    });
    return { ok: true };
  });
}

function mustBeActive(room, interviewId) {
  if (!room?.active || room.active.interviewId !== String(interviewId || '')) throw httpError(409, 'This interview is not going on any more.');
  return room.active;
}

/** The interview is over: every head has saved an evaluation, the candidate leaves and the panel stays. */
export async function finish(req, { interviewId }) {
  const { person, panel, settings } = await moderator(req);
  return inTurn(async () => {
    const active = mustBeActive(await readRoom(settings), interviewId);
    if (active.state !== 'in') throw httpError(409, `${active.name} has not joined yet, so there is nothing to finish.`);
    const row = await getCandidate(settings, active.candidateId);
    const missing = [...new Set(headsToEvaluate(panel, row.evaluations).map((p) => p.team))];
    if (missing.length) throw httpError(409, `Not saved yet: ${missing.join(', ')}. Every head has to save their evaluation first.`);
    await finishInterview(row, person.name);
    await changeRoom(settings, (room) => {
      mustBeActive(room, interviewId);
      return withoutCandidate(room);
    });
    await clearUp(row.id);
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
  });
}

/** For a candidate who never came in, or lost the connection: back to the waiting room. Saved marks stay. */
export async function sendBack(req, { interviewId }) {
  const { settings } = await moderator(req);
  await inTurn(() => changeRoom(settings, (room) => {
    mustBeActive(room, interviewId);
    return withoutCandidate(room);
  }));
  return { ok: true };
}

/** When the call does not work for anybody: a new one, and every open page moves there by itself. */
export async function renewCall(req) {
  const { settings } = await moderator(req);
  await inTurn(() => changeRoom(settings, (room) => ({ ...room, ...newCall(), active: room.active && { ...room.active, jid: '' } })));
  return { ok: true };
}

/* ------------------------------------------------------------------ Evaluations */

async function head(req) {
  const me = await panelMember(req);
  if (!me.person.isHead) throw httpError(403, 'Only the team heads can evaluate candidates.');
  return me;
}

/** Marks are only taken for the candidate who is in the room at this moment. */
async function openInterview(settings, interviewId) {
  const { active } = (await readRoom(settings)) || {};
  if (!active || active.interviewId !== String(interviewId || '')) {
    throw httpError(409, `This interview is not open for marks${active ? `, because ${active.name} is in the room now` : ''}. Nothing was changed.`);
  }
  if (active.state !== 'in') throw httpError(409, `${active.name} has not joined yet. You can evaluate as soon as they are in the room.`);
  return active;
}

/** One head's evaluation of the candidate in the room. Who is signed in decides whose it is, and on which form. */
export async function evaluate(req, body) {
  const { person, settings } = await head(req);
  return inTurn(async () => {
    const active = await openInterview(settings, body.interviewId);
    const saved = await saveEvaluation(settings, person, { ...body, id: active.candidateId });
    await hdel(DRAFTS, saved.id);
    return { mine: evaluationView(saved) };
  });
}

/** What a head has typed so far, so it is still there after a crash or on another device. */
export async function keepDraft(req, body) {
  const { person, settings } = await head(req);
  const active = await openInterview(settings, body.interviewId);
  const marks = Object.fromEntries(
    settings.forms[person.teamId].map((q) => [q.id, clean(body.marks?.[q.id], 6)]).filter(([, mark]) => mark !== '')
  );
  const id = evaluationId({ id: active.interviewId }, person);
  await hset(DRAFTS, id, {
    id, kind: 'evaluation_draft', interviewId: active.interviewId, candidateId: active.candidateId, round: roundKey(settings.round),
    marks, comment: clean(body.comment, 600), team: clean(body.team, 60), position: clean(body.position, 60), at: Date.now(),
  });
  return { ok: true };
}

export async function readDraft(req, interviewId) {
  const { person } = await head(req);
  const draft = await hget(DRAFTS, evaluationId({ id: clean(interviewId, 160) }, person));
  return { draft: draft && { marks: draft.marks, comment: draft.comment, team: draft.team, position: draft.position, at: draft.at } };
}
