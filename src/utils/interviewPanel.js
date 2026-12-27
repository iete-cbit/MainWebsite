/**
 * Who sits on the interview panel, read from Admin → People. Nothing is set up twice: everyone in
 * the Core Committee is on the panel, and those whose post is "... Head" of one of the five teams
 * evaluate, each on their own team's form.
 * Used by the server (which decides what each person may do) and by the screens.
 */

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

export const TEAM_NAMES = TEAMS.map((t) => t.name);
export const teamName = (id) => TEAMS.find((t) => t.id === id)?.name || '';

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

/** Everyone on the panel: heads first. `teamId` is the team whose form they fill in, '' for the others. */
export function interviewPanel(content) {
  return (content?.directory || [])
    .filter((p) => inCoreCommittee(p) && p.name)
    .map((p) => {
      const group = groupLedBy(p.title);
      const team = group && TEAMS.find((t) => t.post.test(group));
      return {
        id: p.id, name: p.name, title: p.title || 'Panel member', email: String(p.email || '').trim(),
        teamId: team ? team.id : '', team: team ? team.name : '', isHead: Boolean(team),
      };
    })
    .sort((a, b) => b.isHead - a.isHead);
}

/**
 * The moderators of the interview room: they let candidates in and finish each interview. `chosen` are
 * the ids the admin picked. Without any it is the Chairperson and the Vice Chairperson, or, when there
 * are none, everyone on the panel who does not have to evaluate.
 */
export function moderatorsOf(panel, chosen) {
  const picked = panel.filter((p) => chosen?.includes(p.id));
  if (picked.length) return picked;
  const chairs = panel.filter((p) => /^(vice[\s-]*)?chair/i.test(p.title));
  const others = chairs.length ? chairs : panel.filter((p) => !p.isHead);
  return others.length ? others : panel;
}

/** Candidates can enter the waiting room this many minutes before their time, and this long after it if the panel runs late. */
export const WAIT_EARLY = 10;
export const WAIT_LATE = 6 * 60;
export const waitOpensAt = (slotAt) => new Date(slotAt).getTime() - WAIT_EARLY * 60000;
export const waitClosesAt = (slotAt, minutes) => new Date(slotAt).getTime() + (minutes + WAIT_LATE) * 60000;

/** The heads whose team has not evaluated this candidate yet. */
export const headsToEvaluate = (panel, evaluations) =>
  panel.filter((p) => p.isHead && !(evaluations || []).some((e) => e.forTeam === p.teamId));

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

/** What the heads chose, a 'team' or a 'position', by how many chose it: [{ choice, votes }], most first. */
export function votesFor(field, evaluations) {
  const votes = new Map();
  for (const e of evaluations || []) if (e[field]) votes.set(e[field], (votes.get(e[field]) || 0) + 1);
  return [...votes].map(([choice, count]) => ({ choice, votes: count })).sort((a, b) => b.votes - a.votes || a.choice.localeCompare(b.choice));
}

/** The team or position most heads chose, or '' when two have the same number. */
export function topChoice(field, evaluations) {
  const [first, second] = votesFor(field, evaluations);
  return first && first.votes !== second?.votes ? first.choice : '';
}
