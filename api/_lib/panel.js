/**
 * The interview panel's side of Executive Board interviews: who is signed in, what they may do,
 * and the video room.
 *
 * Someone is on the panel when the email they signed in to the website with (or their own link from
 * the admin panel) belongs to a Core Committee person in Admin → People. Their post decides the rest:
 * the head of one of the five teams may evaluate, on that team's form; everyone else may only take
 * part. This is looked up on every request, so changing a post takes effect at once.
 *
 * The video itself runs on a public Jitsi server (kMeet unless the admin picks another), shown inside
 * our page. It needs no account or key, and eleven people cost this server nothing.
 */
import crypto from 'node:crypto';
import { clean, getCookie, httpError } from './http.js';
import { getJSON, setJSON } from './store.js';
import { cookieAttrs, uidOf } from './memberAuth.js';
import { makeToken, provenEmails, readToken, signOut, siteOrigin } from './chat.js';
import { getRecentContent } from './content.js';
import { brevoConfigured, sendPanelLinkEmail } from './brevo.js';
import {
  JOIN_EARLY_MS, JOIN_LATE_MS, backupCallUrl, getCandidate, getSettings, loadBoard, loadPanel, ownsRow, saveEvaluation,
} from './interviews.js';
import { TEAM_NAMES, marksOf, maxOf } from '../../src/utils/interviewPanel.js';
import { detailsStatus } from '../../src/utils/people.js';

const COOKIE = 'iete_panel';
const DAY = 24 * 60 * 60;
const LINK_SECONDS = 30 * DAY;
const SESSION_SECONDS = 7 * DAY;
const linkKey = (personId) => `interview-link:${personId}`;
const openKey = (room) => `interview-open:${room}`;

const samePerson = (person, email) => Boolean(person.email && email && uidOf(person.email) === uidOf(email));

/* ------------------------------------------------------------------ Signing in */

/** The panel member behind a link or its cookie, unless a newer link was made or they left the panel. */
async function personOfToken(token, purpose, panel) {
  const data = readToken(token, purpose);
  const person = data && panel.find((p) => p.id === data.person && samePerson(p, data.email));
  if (!person || (await getJSON(linkKey(person.id)))?.key !== data.key) return null;
  return { person, data };
}

async function whoIs(req) {
  const [panel, emails] = await Promise.all([loadPanel(), provenEmails(req)]);
  const cookie = getCookie(req, COOKIE);
  const linked = cookie ? (await personOfToken(cookie, 'panel', panel))?.person : null;
  const person = linked || panel.find((p) => emails.some((e) => samePerson(p, e))) || null;
  return { panel, person, emails };
}

/** The person in Admin → People who is signed in: with their email, or with their own interview link. */
export async function signedInPerson(req) {
  const [{ person, emails }, content] = await Promise.all([whoIs(req), getRecentContent()]);
  return {
    signedIn: Boolean(person || emails.length),
    person: content.directory.find((p) => (person ? p.id === person.id : emails.some((e) => samePerson(p, e)))) || null,
  };
}

export async function panelUseLink(req, body) {
  const found = await personOfToken(clean(body.token, 2000), 'panel-link', await loadPanel());
  if (!found) throw httpError(400, 'This link no longer works. Ask the IETE team for a new one, or sign in with your email.');
  const { person, key, email } = found.data;
  return `${COOKIE}=${makeToken('panel', { person, key, email }, SESSION_SECONDS)}; Max-Age=${SESSION_SECONDS}; ${cookieAttrs(req)}`;
}

export const clearPanelCookie = (req) => `${COOKIE}=; Max-Age=0; ${cookieAttrs(req)}`;

export const panelSignOut = async (req) => [clearPanelCookie(req), ...(await signOut(req))];

/* ------------------------------------------------------------------ What the interview page shows */

function publicPerson(person) {
  return person && { id: person.id, name: person.name, title: person.title, team: person.team, isHead: person.isHead };
}

/**
 * A panel member sees who comes when. A team head also sees who still waits for a time, their own
 * team's form and their own evaluations, never those of the other heads.
 */
export async function interviewHome(req) {
  const { person, emails } = await whoIs(req);
  const settings = await getSettings();
  const base = { round: settings.round };
  if (!person) return { ...base, signedIn: emails.length > 0, person: null };
  const rows = (await loadBoard(settings)).filter((r) => r.recruitment && r.status !== 'skipped' && (r.slotAt || person.isHead));
  return {
    ...base,
    signedIn: true,
    person: publicPerson(person),
    details: detailsStatus((await getRecentContent()).directory.find((p) => p.id === person.id)),
    ...(person.isHead && { form: settings.forms[person.teamId], teams: TEAM_NAMES, positions: settings.positions }),
    interviews: rows
      .sort((a, b) => String(a.slotAt || a.appliedAt).localeCompare(String(b.slotAt || b.appliedAt)))
      .map((r) => ({
        id: r.candidateId,
        name: r.customer?.name || 'Candidate',
        about: [r.customer?.rollNo, r.customer?.year, r.customer?.branch, r.customer?.section, r.customer?.wing].filter(Boolean).join(' · '),
        slotAt: r.slotAt || '',
        minutes: r.minutes || settings.minutes,
        status: r.status,
        mine: person.isHead ? ownEvaluation(r.evaluations, person) : null,
        answers: r.recruitment.answers,
      })),
  };
}

const evaluationView = (e) => ({
  marks: e.marks, comment: e.comment, team: e.team, position: e.position || '', at: e.updatedAt, byAdmin: Boolean(e.byAdmin),
  got: marksOf(e.form, e.marks), max: maxOf(e.form),
});

function ownEvaluation(evaluations, person) {
  const e = evaluations.find((x) => x.personId === person.id && x.forTeam === person.teamId);
  return e ? evaluationView(e) : null;
}

export async function evaluate(req, body) {
  const { person } = await whoIs(req);
  if (!person) throw httpError(401, 'Please sign in to the interview panel.');
  const e = await saveEvaluation(await getSettings(), person, body);
  return { mine: evaluationView(e) };
}

/* ------------------------------------------------------------------ The video room */

/**
 * Whoever enters a Jitsi call first becomes its moderator and could remove others. So a candidate
 * waits until a panel member has gone in, with a few seconds for that person's call to open.
 * Guests of an online meeting wait for a member in the same way.
 */
const HEAD_START_MS = 12 * 1000;
export async function panelIsIn(room, enter) {
  const open = await getJSON(openKey(room));
  if (enter && !open) await setJSON(openKey(room), { at: Date.now() }, 6 * 60 * 60);
  return Boolean(open) && Date.now() - open.at > HEAD_START_MS;
}

/** Lets a panel member, or the candidate at their time, into the room of one interview. */
export async function joinRoom(req, body) {
  const settings = await getSettings();
  const [{ person, emails }, row] = await Promise.all([whoIs(req), getCandidate(settings, clean(body.id, 80)).catch(() => null)]);
  if (!person && !emails.length) throw httpError(401, 'Please sign in to join the interview.');
  const candidate = !person && row && emails.some((e) => ownsRow(row, e));
  if (!row || (!person && !candidate)) throw httpError(404, 'This interview was not found for the email you are signed in with.');
  if (!row.slotAt || !row.room || row.status === 'skipped') throw httpError(400, 'This interview has no time yet.');

  if (candidate) {
    const start = new Date(row.slotAt).getTime();
    if (Date.now() < start - JOIN_EARLY_MS) throw httpError(403, 'It is too early. You can join 10 minutes before your time.');
    if (Date.now() > start + (row.minutes || settings.minutes) * 60000 + JOIN_LATE_MS) {
      throw httpError(403, 'Your interview time has passed. Please contact the IETE team for another time.');
    }
  }

  const name = person ? person.name : row.customer?.name || 'Candidate';
  const about = { role: person ? (person.isHead ? 'head' : 'panel') : 'candidate', title: person ? person.title : 'Candidate' };
  const inside = !row.callUrl;
  if (inside && !(await panelIsIn(row.room, Boolean(person))) && candidate) return { waiting: true };
  return {
    name,
    ...about,
    candidate: { id: row.candidateId, name: row.customer?.name || 'Candidate' },
    slotAt: row.slotAt,
    minutes: row.minutes || settings.minutes,
    backup: backupCallUrl(row),
    call: inside ? { server: settings.callServer, room: row.room } : null,
  };
}

/* ------------------------------------------------------------------ Admin panel */

export const panelForAdmin = (panel) => ({ panel, teams: TEAM_NAMES });

/** A personal sign-in link. Making a new one switches the earlier one off. */
export async function panelLink(req, settings, body) {
  const person = (await loadPanel()).find((p) => p.id === body.personId);
  if (!person) throw httpError(404, 'This person is not on the panel any more.');
  if (!person.email) throw httpError(400, `Add an email for ${person.name} under People first.`);
  if (body.how === 'email' && !brevoConfigured()) {
    throw httpError(503, 'Emails are not set up on this server yet. Copy the link and send it yourself.');
  }
  const key = crypto.randomBytes(9).toString('base64url');
  await setJSON(linkKey(person.id), { key });
  const token = makeToken('panel-link', { person: person.id, email: person.email, key }, LINK_SECONDS);
  const link = `${siteOrigin(req, await getRecentContent())}/interview#in=${token}`;
  if (body.how !== 'email') return { link };
  const sent = await sendPanelLinkEmail({
    to: person.email, name: person.name, title: person.title, canEvaluate: person.isHead, round: settings.round, link,
  });
  if (!sent) throw httpError(502, 'The email could not be sent. Copy the link and send it yourself.');
  return { sent: true };
}
