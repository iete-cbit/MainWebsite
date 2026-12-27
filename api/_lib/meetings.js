/**
 * Online meetings of the Core Committee (and later of other groups, see src/utils/meetings.js).
 *
 * The admin plans them; everyone in the group sees them after signing in on the website, and joins the
 * same video call. Who is in the group is looked up in Admin → People on every request, so adding or
 * removing someone there takes effect at once. The call uses the same server as the interviews, but its
 * own rooms, records and rules: nothing here touches an interview.
 *
 * For one meeting, the admin can also share a link with people outside the group (`guestKey`).
 *
 * Records: `meeting`, one per meeting. `meeting_mail`, one per meeting: whom it was emailed to. That is a
 * record of its own, so changing a meeting while emails go out never loses who was told.
 * `meeting_delivery`, one per meeting: what Brevo says became of each email.
 */
import crypto from 'node:crypto';
import { clean, httpError, makeId } from './http.js';
import { del, hdel, hget, hgetall, hset, incrWithTtl } from './store.js';
import { KINDS, saveRecord } from './records.js';
import { safeEqual, uidOf } from './memberAuth.js';
import { makeToken, readToken, siteOrigin } from './chat.js';
import { getPublished } from './content.js';
import { brevoConfigured, emailResults, sendMeetingEmail } from './brevo.js';
import { getSettings } from './interviews.js';
import { panelIsIn, signedInPerson } from './panel.js';
import { interviewPanel } from '../../src/utils/interviewPanel.js';
import {
  MEETING_GROUPS, OPENS_BEFORE, canJoin, closesAt, endOf, meetingDay, meetingGroup, meetingGroupsOf, meetingHours, meetingTime, opensAt,
  startOf,
} from '../../src/utils/meetings.js';

const MAILS = 'records:meeting_mail';
const DELIVERY = 'records:meeting_delivery';
const YEAR_MS = 366 * 24 * 60 * 60 * 1000;
const SENDING_SECONDS = 5 * 60;

const getContent = async () => (await getPublished()).content;

async function findMeeting(id) {
  const meeting = await hget(KINDS.meeting, clean(id, 40));
  return meeting?.id ? meeting : null;
}

async function meetingById(id) {
  const meeting = await findMeeting(id);
  if (!meeting) throw httpError(404, 'This meeting was not found. It may have been deleted.');
  return meeting;
}

/** Everyone in a group, as Admin → People has them. */
const membersOf = (content, groupId) => {
  const group = meetingGroup(groupId);
  return group ? content.directory.filter((p) => p.name && group.has(p)) : [];
};

/** Members who can get an email. Two entries with the same address get one. */
function reachable(members) {
  const seen = new Set();
  return members.filter((p) => {
    const uid = p.email && uidOf(p.email);
    return uid && !seen.has(uid) && seen.add(uid);
  });
}

/* ------------------------------------------------------------------ Admin: planning */

/** What an email about this meeting would say now. Whoever was told something else has to be told again. */
const newsOf = (meeting) => (meeting.status === 'cancelled' ? 'cancelled' : meeting.startsAt);

/** Each person's email about the meeting as it is now: 'sent', 'delivered', 'failed', '' (not told) or 'no-email'. */
function mailsFor(meeting, members, mail, delivery) {
  const news = newsOf(meeting);
  // Of a meeting that is over, only who was told: people may have joined or left the group since
  const list = Date.now() > endOf(meeting) ? Object.entries(mail?.people || {}).map(([id, m]) => ({ id, name: m.name, title: m.title, email: true })) : members;
  return list.map((p) => {
    const sent = mail?.people[p.id];
    const base = { id: p.id, name: p.name, title: p.title || '' };
    if (sent?.news !== news) return { ...base, state: p.email ? '' : 'no-email', at: '', note: '' };
    return { ...base, state: sent.state, at: sent.at, note: sent.note || '', ...delivery?.results[sent.messageId] };
  });
}

/** When the newest email about the meeting as it is now went out, '' when none did. */
const lastSent = (people) => people.filter((p) => p.state === 'sent' || p.state === 'delivered').map((p) => p.at).sort().at(-1) || '';

export async function meetingBoard() {
  const [content, meetings, mails, deliveries] = await Promise.all([getContent(), hgetall(KINDS.meeting), hgetall(MAILS), hgetall(DELIVERY)]);
  const byId = (list) => new Map(list.map((x) => [x.id, x]));
  const [mailOf, deliveryOf] = [byId(mails), byId(deliveries)];
  return {
    canEmail: brevoConfigured(),
    groups: MEETING_GROUPS.map((g) => ({ id: g.id, name: g.name, people: membersOf(content, g.id).map((p) => ({ id: p.id, name: p.name, noEmail: !p.email })) })),
    meetings: meetings
      .sort((a, b) => startOf(a) - startOf(b))
      .map(({ room, kind, ...meeting }) => {
        const all = membersOf(content, meeting.group);
        const once = new Set(reachable(all).map((p) => p.id));
        const people = mailsFor(meeting, all.filter((p) => !p.email || once.has(p.id)), mailOf.get(meeting.id), deliveryOf.get(meeting.id));
        const told = Object.values(mailOf.get(meeting.id)?.people || {}).some((m) => m.told && m.told !== meeting.startsAt);
        return { ...meeting, mail: { people, sentAt: lastSent(people), oldTime: told && meeting.status !== 'cancelled' } };
      }),
  };
}

const newRoom = () => `CBIT-IETE-Meeting-${crypto.randomBytes(9).toString('base64url')}`;

export async function saveMeeting({ id, group, title, startsAt, minutes, about }) {
  const before = id ? await meetingById(id) : null;
  const name = clean(title, 100);
  if (!name) throw httpError(400, 'Give the meeting a title.');
  if (!before && !meetingGroup(group)) throw httpError(400, 'Choose who the meeting is for.');
  const start = new Date(startsAt).getTime();
  if (!Number.isFinite(start)) throw httpError(400, 'Pick the date and time of the meeting.');
  const when = new Date(start).toISOString();
  if (when !== before?.startsAt) {
    if (start <= Date.now()) throw httpError(400, 'This time is already over. Pick a later one.');
    if (start > Date.now() + YEAR_MS) throw httpError(400, 'Pick a date within the next year.');
  }
  const length = Math.floor(Number(minutes));
  if (!Number.isFinite(length) || length < 5 || length > 480) throw httpError(400, 'A meeting can take 5 minutes to 8 hours.');
  await saveRecord({
    id: makeId('MEET'),
    kind: 'meeting',
    group,
    status: 'scheduled',
    // Hard to guess, and only given to members of the group
    room: newRoom(),
    createdAt: new Date().toISOString(),
    ...before,
    title: name,
    startsAt: when,
    minutes: length,
    about: clean(about, 1000),
  });
  return meetingBoard();
}

/** Cancels a meeting, or brings it back. */
export async function cancelMeeting({ id, cancelled }) {
  const meeting = await meetingById(id);
  if (endOf(meeting) <= Date.now()) throw httpError(400, 'This meeting is already over.');
  await saveRecord({ ...meeting, status: cancelled ? 'cancelled' : 'scheduled' });
  return meetingBoard();
}

/** Turns the link for guests on or off. A link that was turned off never works again: the next one is new. */
export async function shareMeeting({ id, on }) {
  const meeting = await meetingById(id);
  if (!on) {
    // Before the call opens nobody has its room yet, or only from an earlier time: they need the new one
    await saveRecord({ ...meeting, guestKey: '', room: canJoin(meeting) ? meeting.room : newRoom() });
  } else {
    if (meeting.status === 'cancelled') throw httpError(400, 'This meeting is cancelled.');
    if (endOf(meeting) <= Date.now()) throw httpError(400, 'This meeting is already over.');
    if (!meeting.guestKey) await saveRecord({ ...meeting, guestKey: crypto.randomBytes(12).toString('base64url') });
  }
  return meetingBoard();
}

export async function deleteMeeting(id) {
  if (!(await findMeeting(id))) return null;
  await Promise.all([hdel(MAILS, id), hdel(DELIVERY, id)]);
  await hdel(KINDS.meeting, id);
  return {};
}

/* ------------------------------------------------------------------ Admin: emails */

/**
 * Emails everyone in the group who was not told yet. Pressing twice, or two admins at once, never sends
 * anything twice: only one can send at a time, and everybody it went to is remembered right away.
 * `again` sends it to all of them once more; it has to be the time of the last emails, so that it only
 * works for someone who saw that they went out.
 */
export async function remind(req, { id, again = '' }) {
  if (!brevoConfigured()) throw httpError(503, 'Emails are not set up on this server yet. Members still see the meeting when they sign in.');
  const { id: meetingId } = await meetingById(id);
  const sending = `meeting-mail:${meetingId}`;
  if ((await incrWithTtl(sending, SENDING_SECONDS)) > 1) throw httpError(409, 'These emails are being sent right now. Refresh in a moment to see who got one.');
  try {
    // Read only now: another admin may have just finished
    const [meeting, content, saved, delivery] = await Promise.all([meetingById(meetingId), getContent(), hget(MAILS, meetingId), hget(DELIVERY, meetingId)]);
    const cancelled = meeting.status === 'cancelled';
    if (Date.now() > (cancelled ? startOf(meeting) : endOf(meeting))) throw httpError(400, 'This meeting is over, so there is nothing to tell any more.');
    const members = reachable(membersOf(content, meeting.group));
    if (!members.length) throw httpError(400, 'Nobody in this group has an email yet. Add their emails under People.');
    const now = mailsFor(meeting, members, saved, delivery);
    const last = lastSent(now);
    if (again && again !== last) throw httpError(409, 'These emails were sent again in the meantime. Refresh to see who got one.');
    const due = members.filter((p, i) => again || !['sent', 'delivered'].includes(now[i].state));
    if (!due.length) throw httpError(409, 'Everyone has got this email already.');

    const mail = saved || { id: meetingId, kind: 'meeting_mail', people: {}, createdAt: new Date().toISOString() };
    const page = `${siteOrigin(req, content)}/meetings`;
    const group = meetingGroup(meeting.group).name;
    const seconds = Math.ceil((closesAt(meeting) - Date.now()) / 1000);
    const failed = [];
    // Saved after every few, so that a restart halfway does not send them again
    for (let i = 0; i < due.length; i += 5) {
      await Promise.all(due.slice(i, i + 5).map(async (p) => {
        const told = mail.people[p.id]?.told || '';
        const entry = { name: p.name, title: p.title || '', news: newsOf(meeting), at: new Date().toISOString(), told };
        try {
          const sent = await sendMeetingEmail({
            to: String(p.email).trim(),
            name: p.name,
            group,
            title: meeting.title,
            day: meetingDay(startOf(meeting)),
            hours: meetingHours(meeting),
            about: meeting.about,
            cancelled,
            was: !cancelled && told && told !== meeting.startsAt ? `${meetingDay(told)}, ${meetingTime(told)}` : '',
            opensBefore: OPENS_BEFORE,
            link: `${page}/${meetingId}#in=${makeToken('meeting', { meeting: meetingId, person: p.id, uid: uidOf(p.email) }, seconds)}`,
            page,
          });
          mail.people[p.id] = { ...entry, state: 'sent', messageId: typeof sent === 'string' ? sent : '', told: cancelled ? told : meeting.startsAt };
        } catch (err) {
          console.error('[meetings]', err?.message || err);
          mail.people[p.id] = { ...entry, state: 'failed', note: clean(err?.message, 160) };
          failed.push(p.name);
        }
      }));
      await hset(MAILS, meetingId, { ...mail, updatedAt: new Date().toISOString() });
    }
    return { sent: due.length - failed.length, failed, ...(await meetingBoard()) };
  } finally {
    await del(sending).catch(() => {});
  }
}

/** Asks Brevo what became of the emails that are still on their way. */
export async function checkDelivery({ id }) {
  const { id: meetingId } = await meetingById(id);
  const [mail, saved] = await Promise.all([hget(MAILS, meetingId), hget(DELIVERY, meetingId)]);
  const results = { ...saved?.results };
  const open = Object.values(mail?.people || {}).filter((m) => m.messageId && results[m.messageId]?.state !== 'delivered');
  if (open.length && brevoConfigured()) {
    const news = await emailResults(open.map((m) => m.messageId), open.map((m) => m.at).sort()[0]).catch((err) => {
      console.error('[meetings]', err?.message || err);
      return new Map(); // They stay "sent", which is still true
    });
    if (news.size) {
      Object.assign(results, Object.fromEntries(news));
      await hset(DELIVERY, meetingId, { id: meetingId, kind: 'meeting_delivery', results, createdAt: saved?.createdAt || new Date().toISOString() });
    }
  }
  return meetingBoard();
}

/* ------------------------------------------------------------------ Members */

/** The parts a member may see. The room is only given to those who join. */
const forMember = (meeting) => ({
  id: meeting.id, group: meetingGroup(meeting.group).name, title: meeting.title, about: meeting.about, startsAt: meeting.startsAt, minutes: meeting.minutes, status: meeting.status,
});

const isIn = (person, meeting) => meetingGroupsOf(person).some((g) => g.id === meeting.group);

/** The signed-in member's page: what is planned for their groups. */
export async function myMeetings(req) {
  const [{ person, signedIn }, content] = await Promise.all([signedInPerson(req), getContent()]);
  const groups = meetingGroupsOf(person);
  if (!groups.length) return { signedIn, person: null };
  const meetings = (await hgetall(KINDS.meeting)).filter((m) => isIn(person, m) && Date.now() < closesAt(m));
  const panel = interviewPanel(content).find((p) => p.id === person.id);
  return {
    signedIn,
    person: { name: person.name, title: person.title || '' },
    groups: groups.map((g) => g.name),
    // Where they do their part in the interviews
    interviews: panel ? { page: panel.isHead ? '/team-head' : '/interview', label: panel.isHead ? `${panel.team} Head Dashboard` : 'Interviews' } : null,
    meetings: meetings.sort((a, b) => startOf(a) - startOf(b)).map(forMember),
  };
}

/** The member our email was sent to. Its link works for one meeting, while they are in the group with that email. */
async function memberOfEmail(meeting, token) {
  const link = token ? readToken(clean(token, 2000), 'meeting') : null;
  if (link?.meeting !== meeting.id) return null;
  const invited = (await getContent()).directory.find((p) => p.id === link.person && p.email && uidOf(p.email) === link.uid);
  return isIn(invited, meeting) ? invited : null;
}

/**
 * One meeting and who opens it: the signed-in member, the member our email was sent to, or a guest with the
 * link that the admin shared. Everybody else gets nothing back, not even whether there is such a meeting.
 */
async function findFor(req, { id, token, guest }) {
  const [meeting, { person, signedIn }] = await Promise.all([findMeeting(id), signedInPerson(req)]);
  if (!meeting) {
    if (meetingGroupsOf(person).length) throw httpError(404, 'This meeting was not found. It may have been deleted.');
    return { signedIn };
  }
  if (isIn(person, meeting)) return { meeting, person, signedIn, member: true };
  const invited = await memberOfEmail(meeting, token);
  if (invited) return { meeting, person: invited, signedIn };
  if (meeting.guestKey && safeEqual(meeting.guestKey, clean(guest, 100))) return { meeting, signedIn, guest: true };
  return { signedIn };
}

/** What the page of one meeting shows before joining. `member`: signed in, so the other meetings are there too. */
export async function openMeeting(req, body) {
  const { meeting, person, signedIn, member = false, guest = false } = await findFor(req, body);
  if (!meeting) return { signedIn, person: null };
  // The description is for the group
  if (guest) return { signedIn, guest, person: null, meeting: { ...forMember(meeting), about: '' } };
  return { signedIn, member, person: { name: person.name }, meeting: forMember(meeting) };
}

/** Guests type their own name. In the call it always ends with "(Guest)". */
function guestName(value) {
  const name = clean(value, 60).replace(/\s+/g, ' ');
  if (!/[\p{L}\p{N}]/u.test(name)) throw httpError(400, 'Please type your name, so that the others know who you are.');
  return name;
}

export async function joinMeeting(req, body) {
  const { meeting, person, signedIn, guest } = await findFor(req, body);
  if (!meeting) {
    if (body.guest) throw httpError(403, 'This link does not work any more. Ask the person who sent it for a new one.');
    throw signedIn ? httpError(403, 'This meeting is only for the members of its group.') : httpError(401, 'Please sign in to join the meeting.');
  }
  if (meeting.status === 'cancelled') throw httpError(403, 'This meeting is cancelled.');
  if (!canJoin(meeting)) {
    throw httpError(403, Date.now() < opensAt(meeting) ? `It is too early. The meeting opens at ${meetingTime(opensAt(meeting))} on ${meetingDay(opensAt(meeting))}.` : 'This meeting is over.');
  }
  const name = guest ? guestName(body.name) : person.name;
  if (!(await panelIsIn(meeting.room, !guest)) && guest) return { waiting: true };
  return {
    name,
    title: guest ? 'Guest' : person.title || meetingGroup(meeting.group).name,
    role: guest ? 'guest' : 'member',
    slotAt: meeting.startsAt,
    minutes: meeting.minutes,
    call: { server: (await getSettings()).callServer, room: meeting.room },
    // Another public call with the same name, for when the first one does not work
    backup: `https://meet.jit.si/${meeting.room}`,
  };
}
