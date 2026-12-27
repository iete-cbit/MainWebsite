/**
 * Online meetings of the club's own groups. Used by the server, which decides who may do what, and by
 * the screens.
 *
 * Who belongs to a group is read from Admin → People, so nobody is set up twice. To hold meetings with
 * another group later, add it here: the admin panel, the emails and the members' page follow by themselves.
 */
import { inCoreCommittee } from './interviewPanel.js';

export const MEETING_GROUPS = [
  { id: 'cc', name: 'Core Committee', has: inCoreCommittee },
];

export const meetingGroup = (id) => MEETING_GROUPS.find((g) => g.id === id) || null;

/** The groups someone from Admin → People belongs to. */
export const meetingGroupsOf = (person) => (person ? MEETING_GROUPS.filter((g) => g.has(person)) : []);

const MINUTE = 60 * 1000;
/** The call opens when the reminder goes out, and stays open a while for meetings that run late. */
export const OPENS_BEFORE = 30;
const CLOSES_AFTER = 60;

export const startOf = (meeting) => new Date(meeting.startsAt).getTime();
export const endOf = (meeting) => startOf(meeting) + meeting.minutes * MINUTE;
export const opensAt = (meeting) => startOf(meeting) - OPENS_BEFORE * MINUTE;
export const closesAt = (meeting) => endOf(meeting) + CLOSES_AFTER * MINUTE;

/** 'cancelled', or by the time: 'scheduled', 'open' (starts soon), 'live' or 'over'. */
export function meetingStage(meeting, now = Date.now()) {
  if (meeting.status === 'cancelled') return 'cancelled';
  if (now < opensAt(meeting)) return 'scheduled';
  if (now < startOf(meeting)) return 'open';
  return now < endOf(meeting) ? 'live' : 'over';
}

export const STAGE_WORDS = { scheduled: 'Scheduled', open: 'Starts soon', live: 'Happening now', over: 'Finished', cancelled: 'Cancelled' };

/** The page of a meeting for people outside the group, once the admin shared it. */
export const guestPath = (meeting) => `/meetings/${encodeURIComponent(meeting.id)}#guest=${meeting.guestKey}`;

export const canJoin = (meeting, now = Date.now()) => meeting.status !== 'cancelled' && now >= opensAt(meeting) && now <= closesAt(meeting);

const inIndia = (moment, options) => new Date(moment).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...options });
/** '6:00 pm' */
export const meetingTime = (moment) => inIndia(moment, { hour: 'numeric', minute: '2-digit' });
/** 'Monday, 28 December' */
export const meetingDay = (moment) => inIndia(moment, { weekday: 'long', day: 'numeric', month: 'long' });
/** '6:00 pm to 7:00 pm' */
export const meetingHours = (meeting) => `${meetingTime(startOf(meeting))} to ${meetingTime(endOf(meeting))}`;

/** '45 min', '1 hour', '1 hour 30 min' */
export function lengthInWords(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} hour${hours === 1 ? '' : 's'}`, rest && `${rest} min`].filter(Boolean).join(' ');
}
