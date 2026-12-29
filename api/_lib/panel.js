/**
 * The interview panel's side of Executive Board interviews: who is signed in, what they may do, and
 * their dashboard. The interview room itself is in interviewRoom.js.
 *
 * Someone is on the panel when the email they signed in to the website with (or their own link from
 * the admin panel) belongs to a Core Committee person in Admin → People. Their post decides the rest:
 * the head of one of the five teams has a scorecard of their own, and everyone else shares one. This is
 * looked up on every request, so changing a post takes effect at once.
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
import { getSettings, loadBoard, loadPanel } from './interviews.js';
import { TEAM_NAMES, interviewPanel, marksOf, maxOf } from '../../src/utils/interviewPanel.js';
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

/** Pages that ask all the time use the `recent` content, which another copy of the server may have changed a minute ago. */
export async function whoIs(req, { recent = false } = {}) {
  const [panel, emails] = await Promise.all([recent ? getRecentContent().then(interviewPanel) : loadPanel(), provenEmails(req)]);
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
  return person && { id: person.id, name: person.name, title: person.title, team: person.team, isHead: person.isHead, card: person.card };
}

export const aboutCandidate = (r) =>
  [r.customer?.rollNo, r.customer?.year, r.customer?.branch, r.customer?.section, r.customer?.wing].filter(Boolean).join(' · ');

/**
 * A panel member sees who comes when, the scorecard they fill in and what is saved on it, never the
 * other scorecards. A team head also sees who still waits for a time.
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
    form: settings.forms[person.cardId], // while nobody is in the room; the room sends the one for each candidate
    teams: TEAM_NAMES,
    positions: settings.positions,
    interviews: rows
      .sort((a, b) => String(a.slotAt || a.appliedAt).localeCompare(String(b.slotAt || b.appliedAt)))
      .map((r) => ({
        id: r.candidateId,
        name: r.customer?.name || 'Candidate',
        about: aboutCandidate(r),
        slotAt: r.slotAt || '',
        minutes: r.minutes || settings.minutes,
        status: r.status,
        mine: ownEvaluation(r.evaluations, person),
        answers: r.recruitment.answers,
      })),
  };
}

/** form: what is asked now. `isOther` when the marks were given on other questions, as the candidate's choices or the form were changed since. */
export const evaluationView = (e, form = e.form) => ({
  marks: e.marks, comment: e.comment, team: e.team, position: e.position || '', at: e.updatedAt, by: e.by, byAdmin: Boolean(e.byAdmin),
  got: marksOf(e.form, e.marks), max: maxOf(e.form), ...(form.some((q) => e.marks[q.id] === undefined) && { isOther: true }),
});

/** What is saved on this person's scorecard. The shared one counts for everyone who shares it. */
export function ownEvaluation(evaluations, person, form) {
  const e = evaluations.find((x) => x.forTeam === person.cardId && !x.isFill && (!person.isHead || x.personId === person.id));
  return e ? evaluationView(e, form) : null;
}

/* ------------------------------------------------------------------ Online meetings */

/**
 * Whoever enters a Jitsi call first becomes its moderator and could remove others. So the guests of an
 * online meeting wait until a member has gone in, with a few seconds for that person's call to open.
 */
const HEAD_START_MS = 12 * 1000;
export async function panelIsIn(room, enter) {
  const open = await getJSON(openKey(room));
  if (enter && !open) await setJSON(openKey(room), { at: Date.now() }, 6 * 60 * 60);
  return Boolean(open) && Date.now() - open.at > HEAD_START_MS;
}

/** Guests, of a meeting or in the interview room, type their own name. In the call it always ends with "(Guest)". */
export function guestName(value) {
  const name = clean(value, 60).replace(/\s+/g, ' ');
  if (!/[\p{L}\p{N}]/u.test(name)) throw httpError(400, 'Please type your name, so that the others know who you are.');
  return name;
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
