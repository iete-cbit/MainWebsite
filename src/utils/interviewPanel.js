/**
 * Who sits on the interview panel, read from Admin → People. Nothing is set up twice: everyone in
 * the Core Committee is on the panel. Those whose post is "... Head" of one of the five teams have a
 * scorecard each, and all the others share one. What a head is asked depends on the candidate: see
 * scorecardFor in recruitment.js.
 * Used by the server (which decides what each person may do) and by the screens.
 */
import { dayNumber } from './interviewPlan.js';

const PANEL_GROUP = 'core committee';
export const inCoreCommittee = (person) => String(person?.roleType || '').trim().toLowerCase() === PANEL_GROUP;

/** The five IETE teams, how their head's post may be written, and the official evaluation form of each. */
export const TEAMS = [
  {
    id: 'technical',
    name: 'Technical',
    post: /^tech/i,
    form: [
      'Documentation & Formal Letter Writing',
      'Google Forms, Sheets & Excel Knowledge',
      'Report Preparation & Organizational Skills',
      'Attention to Detail & Accuracy',
      'Communication & Responsibility',
    ],
  },
  {
    id: 'events',
    name: 'Events',
    post: /^events?\b/i, // also "Events & Finance"
    form: [
      'Event Planning & Management',
      'Leadership & Team Coordination',
      'Communication & Interpersonal Skills',
      'Problem-Solving & Decision-Making',
      'Initiative & Responsibility',
    ],
  },
  {
    id: 'design',
    name: 'Design',
    post: /^design/i,
    form: [
      'Creativity & Originality',
      'Design Skills & Software Knowledge',
      'Visual Communication & Aesthetic Sense',
      'Branding & Design Consistency',
      'Attention to Detail & Timely Delivery',
    ],
  },
  {
    id: 'pr',
    name: 'PR',
    post: /^(p\.?\s?r\b|public relations)/i,
    form: [
      'Communication & Interpersonal Skills',
      'Publicity & Promotional Ideas',
      'Content Writing & Caption Creation',
      'Social Media Awareness',
      'Creativity & Audience Engagement',
    ],
  },
  {
    id: 'media',
    name: 'Media',
    post: /^media\b/i,
    form: [
      'Photography & Camera Handling',
      'Videography Skills',
      'Photo & Video Editing Skills',
      'Creativity & Visual Storytelling',
      'Content Management & Timely Delivery',
    ],
  },
];

/** The general scorecard. Everyone on the panel who is not a team head fills it in together. */
export const SHARED = {
  id: 'panel',
  name: 'Core Committee',
  form: [
    'Communication & Confidence',
    'Commitment & Availability',
    'Teamwork & Leadership',
    'Interest in IETE & New Ideas',
    'Overall Suitability for the Executive Board',
  ],
};

/** All scorecards of an interview, and whose each one is. */
export const CARDS = [...TEAMS, SHARED];

export const TEAM_NAMES = TEAMS.map((t) => t.name);
export const cardName = (id) => CARDS.find((c) => c.id === id)?.name || '';

/** Posts on the Executive Board that the heads choose from, unless the admin changes the list. */
export const DEFAULT_POSITIONS = [
  'Technical Deputy Head',
  'Events & Finance Deputy Head',
  'Design Deputy Head',
  'PR Deputy Head',
  'Media Deputy Head',
  'Executive Member',
];

/** Five questions of 5 marks each: 25 in all. */
export const officialForm = (team) => team.form.map((label, i) => ({ id: `${team.id}-${i + 1}`, label, max: 5 }));

export const maxOf = (form) => form.reduce((sum, q) => sum + q.max, 0);
export const marksOf = (form, marks) => form.reduce((sum, q) => sum + Math.min(q.max, Math.max(0, Number(marks?.[q.id]) || 0)), 0);

/** 'Technical Head' → 'Technical', 'Head of Design' → 'Design', anything else → ''. */
function groupLedBy(title) {
  const post = String(title || '').trim().replace(/\s+/g, ' ');
  if (/\b(co|vice|deputy|assistant|asst\.?|joint|former|ex)[\s-]*head\b/i.test(post)) return '';
  const team = /^head(?:\s+of|\s*[,:-])\s+(.+)$/i.exec(post)?.[1] || /^(.+?)\s+head$/i.exec(post)?.[1] || '';
  return team.replace(/\s+team$/i, '').trim();
}

/** Everyone on the panel: heads first. `teamId` is the team they lead, '' for the others, and `cardId` the scorecard they fill in. */
export function interviewPanel(content) {
  return (content?.directory || [])
    .filter((p) => inCoreCommittee(p) && p.name)
    .map((p) => {
      const group = groupLedBy(p.title);
      const team = group && TEAMS.find((t) => t.post.test(group));
      return {
        id: p.id, name: p.name, title: p.title || 'Panel member', email: String(p.email || '').trim(),
        teamId: team ? team.id : '', team: team ? team.name : '', isHead: Boolean(team),
        cardId: (team || SHARED).id, card: (team || SHARED).name,
      };
    })
    .sort((a, b) => b.isHead - a.isHead);
}

/** The Chairperson and the Vice Chairperson. */
export const isChair = (p) => /^(vice[\s-]*)?chair/i.test(p.title);

/**
 * The moderators of the interview room: they let candidates in and finish each interview. The Chairperson
 * and the Vice Chairperson always are, with those the admin picked (`chosen`, their ids). When there is
 * nobody of either kind it is everyone on the panel who does not have to evaluate.
 */
export function moderatorsOf(panel, chosen) {
  const picked = panel.filter((p) => isChair(p) || chosen?.includes(p.id));
  if (picked.length) return picked;
  const others = panel.filter((p) => !p.isHead);
  return others.length ? others : panel;
}

/** Only one person writes on the shared scorecard at a time. After this long it is back with the first of its keepers. */
const PEN_MS = 12 * 60 * 60 * 1000;

/**
 * Who writes on the shared scorecard now, the `holder`. At first it is the Chairperson, or else the Vice
 * Chairperson. They can hand it to any of the `others`. The `keepers` can also take it back, for when the
 * holder loses the connection: the two chairs, and moderators who are not heads.
 * given: { to, at }, the last time it was handed on
 */
export function sharedCardWith(panel, chosen, given) {
  const others = panel.filter((p) => !p.isHead);
  const rank = (p) => (/^chair/i.test(p.title) ? 0 : isChair(p) ? 1 : 2);
  const moderators = moderatorsOf(panel, chosen);
  const able = others.filter((p) => isChair(p) || moderators.includes(p)).sort((a, b) => rank(a) - rank(b));
  const keepers = able.length ? able : others;
  const now = given && Date.now() - given.at < PEN_MS && others.find((p) => p.id === given.to);
  return { holder: now || keepers[0] || null, keepers, others };
}

/**
 * The waiting room opens for everyone when the first interview of that day starts, and for the first ones
 * a little before their own time. It stays open for hours after their time, as the panel may run late.
 */
const WAIT_EARLY = 10;
const WAIT_LATE = 6 * 60;
export function waitOpensAt(slotAt, rows) {
  const own = new Date(slotAt).getTime();
  const sameDay = rows
    .filter((r) => r.slotAt && r.status !== 'skipped' && dayNumber(r.slotAt) === dayNumber(own))
    .map((r) => new Date(r.slotAt).getTime());
  return Math.min(own - WAIT_EARLY * 60000, ...sameDay);
}
export const waitClosesAt = (slotAt, minutes) => new Date(slotAt).getTime() + (minutes + WAIT_LATE) * 60000;

/** The scorecards every candidate gets: one for each team with a head, and the shared one. [{ id, name, people }] */
export const scorecards = (panel) =>
  CARDS.map((c) => ({ id: c.id, name: c.name, people: panel.filter((p) => p.cardId === c.id) })).filter((c) => c.people.length);

/** Those of them that are not saved yet for this candidate. */
export const openScorecards = (panel, evaluations) =>
  scorecards(panel).filter((c) => !(evaluations || []).some((e) => e.forTeam === c.id));

/**
 * Where an interview stands: 'pending' (no time yet), 'scheduled', 'waiting' (in the waiting room),
 * 'ongoing', 'finished' or 'missed'. `room` is what the interview room says: who is in it and who waits.
 */
export function stageOf({ id, slotAt, status }, room) {
  if (room?.active?.id === id) return 'ongoing';
  if (status === 'no_show') return 'missed';
  if (status === 'done') return 'finished';
  if (!slotAt) return 'pending';
  return room?.queue?.some((q) => q.id === id && q.here) ? 'waiting' : 'scheduled';
}

/** What the scorecards say, a 'team' or a 'position', by how many chose it: [{ choice, votes }], most first. */
export function votesFor(field, evaluations) {
  const votes = new Map();
  for (const e of evaluations || []) if (e[field]) votes.set(e[field], (votes.get(e[field]) || 0) + 1);
  return [...votes].map(([choice, count]) => ({ choice, votes: count })).sort((a, b) => b.votes - a.votes || a.choice.localeCompare(b.choice));
}

/** The team or position with the most votes, or '' when two have the same number. */
export function topChoice(field, evaluations) {
  const [first, second] = votesFor(field, evaluations);
  return first && first.votes !== second?.votes ? first.choice : '';
}

/** The page behind the link for guests of the interviews, such as alumni. */
export const guestPath = (key) => `/interview/guest#key=${key}`;
