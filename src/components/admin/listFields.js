import { choice, date, number, rollNumber, text, yesNo } from '../../utils/arrange';
import { formatEventFeeBadge, hasStructuredPricing } from '../../utils/eventDetails';
import { eventTimes, EVENT_STATUSES, getEventStatus } from '../../utils/eventSchedule';
import { registrationState } from '../../utils/events';
import { STARS } from '../../utils/feedback';
import { TEAM_NAMES } from '../../utils/interviewPanel';
import { meetingGroup, meetingStage, STAGE_WORDS } from '../../utils/meetings';
import { missingDetails } from '../../utils/people';
import { planDuration } from '../../utils/plans';
import { firstAnswer, firstPreference, teamIn } from '../../utils/recruitment';
import { isTold } from './memberHelpers';

/**
 * What every list of the admin panel can be sorted and filtered by (see utils/arrange.js). The values are
 * read from the records when they are needed and kept nowhere else. Memberships: see memberFields.js.
 */

const same = (list) => list.map((x) => [x, x]);
export const SIZES = same(['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']);
const PAYMENT_WAYS = [['live', 'Online'], ['offline', 'Offline'], ['imported', 'In the uploaded sheet'], ['free', 'Free'], ['simulator', 'Test payment']];
export const paidBy = (of) => choice('payment', 'Paid through', of, { choices: PAYMENT_WAYS, none: 'Not known' });

/** The questions of a form with a few fixed answers. read: how one answer counts */
function answerFields(rows, answersOf, { skip = () => false, read = (v) => v } = {}) {
  const asked = new Map();
  for (const row of rows) {
    for (const a of answersOf(row)) if (['select', 'checkbox', 'rating'].includes(a.type) && !skip(row, a)) asked.set(a.id, a);
  }
  return [...asked.values()].map(({ id, label, type }) =>
    choice(`answer-${id}`, label, (r) => read(answersOf(r).find((a) => a.id === id)?.value), {
      none: 'Not answered',
      ...(type === 'rating' && { choices: STAR_CHOICES }),
    }));
}

/* ---------------------------------------------------------------- students */

export const studentFields = (yearOf) => [
  text('name', 'Name', (r) => r.customer?.sscName || r.customer?.name),
  rollNumber((r) => r.customer?.rollNo),
  choice('year', 'Year', yearOf),
  choice('branch', 'Branch', (r) => r.customer?.branch),
  choice('section', 'Section', (r) => r.customer?.section),
  text('email', 'Email', (r) => r.customer?.email),
];

/** EB recruitment. statusOf: the interview as it is now; words for its statuses and for the board. */
export function candidateFields(rows, { statusOf, statuses, noTime, boardStatuses }) {
  const teams = same(TEAM_NAMES);
  const asTeam = (v) => (TEAM_NAMES.includes(teamIn(v)) ? teamIn(v) : v);
  return [
    ...studentFields((r) => r.member?.year || r.customer?.year),
    choice('first', 'First preference', firstPreference, { choices: teams, none: 'No first preference' }),
    ...answerFields(rows, (r) => r.recruitment?.answers || [], { skip: (r, a) => firstAnswer(r) === a, read: asTeam }),
    date('sent', 'Form sent on', (r) => r.recruitment?.submittedAt),
    choice('plan', 'Plan', (r) => r.member?.planName || r.planName),
    date('slot', 'Interview time', (r) => r.slotAt, { up: true }),
    choice('status', 'Interview status', (r) => (r.recruitment ? statusOf(r) : ''), { choices: statuses, none: noTime }),
    yesNo('told', 'Time by email', (r) => r.slotAt && isTold(r), ['Emailed', 'Not emailed']),
    number('score', 'Score', (r) => r.score),
    number('cards', 'Scorecards saved', (r) => new Set((r.evaluations || []).map((e) => e.forTeam)).size),
    number('rank', 'Rank', (r) => r.rank, { up: true, ways: ['Best first', 'Last first'] }),
    choice('board', 'Executive Board', (r) => r.ebStatus, { choices: boardStatuses.filter(([id]) => id), none: boardStatuses.find(([id]) => !id)[1] }),
    choice('team', 'Final team', (r) => r.team, { choices: teams, none: 'No team yet' }),
    choice('position', 'Position', (r) => r.ebRole, { none: 'No position yet' }),
  ];
}

/* ---------------------------------------------------------------- orders and registrations */

/** statuses: [[id, words]], statusOf(r): one of them. nameOf(r): the name on the line */
export const orderFields = ({ statuses, statusOf, nameOf }) => [
  text('name', 'Name to print', nameOf),
  rollNumber((r) => r.printDetails?.rollNo || r.customer?.rollNo),
  text('id', 'Order ID', (r) => r.id),
  date('at', 'Ordered on', (r) => r.createdAt),
  choice('status', 'Status', statusOf, { choices: statuses }),
  choice('item', 'Item', (r) => r.lines?.map((l) => l.title)),
  choice('size', 'Size', (r) => r.lines?.map((l) => l.size), { choices: SIZES }),
  choice('color', 'Color', (r) => r.lines?.map((l) => l.color)),
  number('pieces', 'Number of pieces', (r) => r.lines?.reduce((n, l) => n + (Number(l.qty) || 0), 0)),
  number('amount', 'Total', (r) => r.amount),
  yesNo('discount', 'Discount', (r) => Number(r.memberDiscount) > 0 || Number(r.discount) > 0),
  paidBy((r) => r.paymentMode),
  choice('post', 'Executive Board post', (r) => r.ebMember?.role),
  text('email', 'Email', (r) => r.customer?.email),
];

/** events: [[id, name]] of the list, or nothing when it is about one event */
export const passFields = (rows, { statuses, statusOf, nameOf, events }) => [
  ...(events ? [choice('event', 'Event', (r) => r.eventId, { choices: events })] : []),
  text('name', 'Name or team', nameOf),
  text('leader', 'Leader', (r) => r.leader?.name),
  rollNumber((r) => r.leader?.rollNo),
  date('at', 'Registered on', (r) => r.createdAt),
  choice('status', 'Status', statusOf, { choices: statuses }),
  choice('college', 'College', (r) => r.college || r.leader?.college),
  choice('track', 'Track', (r) => r.track),
  number('people', 'People in the team', (r) => 1 + (r.teammates?.length || 0)),
  number('fee', 'Fee', (r) => Number(r.amount) || 0),
  paidBy((r) => (Number(r.amount) > 0 ? r.paymentMode : 'free')),
  choice('isf', 'IETE-ISF member', (r) => (!r.isIsfMember ? 'no' : r.waiverVerified ? 'yes' : 'unknown'), { choices: [['yes', 'Yes'], ['unknown', 'ID not found'], ['no', 'No']] }),
  choice('slot', 'Slot', (r) => r.slot, { none: 'The usual one' }),
  yesNo('certificate', 'Certificate', (r) => r.certificateIssued || r.certificateUrl || r.checkedIn, ['Ready', 'Not yet']),
  ...answerFields(rows, (r) => r.customAnswers || []),
  text('email', 'Email', (r) => r.leader?.email),
];

/* ---------------------------------------------------------------- inbox, chats, meetings */

export const messageFields = ({ statuses, typeOf }) => [
  text('name', 'Name', (m) => m.senderName),
  text('project', 'Project', (m) => m.projectTitle),
  date('at', 'Received on', (m) => m.createdAt),
  choice('type', 'Kind', typeOf),
  choice('to', 'Sent to', (m) => m.personName),
  choice('topic', 'Topic', (m) => m.topic),
  choice('status', 'Status', (m) => m.status, { choices: statuses }),
  rollNumber((m) => m.rollNo),
  choice('college', 'College', (m) => m.college),
  yesNo('files', 'Files or links', (m) => m.links?.length || m.attachments?.length),
  text('email', 'Contact', (m) => m.senderContact),
];

export const profileFields = (statuses) => [
  text('name', 'Name', (p) => p.name),
  date('at', 'Asked on', (p) => p.createdAt),
  choice('status', 'Status', (p) => p.status, { choices: statuses }),
  choice('role', 'Group', (p) => p.roleType),
  text('title', 'Post', (p) => p.title),
  choice('batch', 'Batch', (p) => p.batch),
  choice('area', 'Area', (p) => p.wing),
  text('topics', 'Topics', (p) => p.topics),
  text('email', 'Email', (p) => p.email),
];

/** People, and with `chat` (person → { state, chats, waiting }) the same people under Chats. */
export const personFields = ({ states, chatOf } = {}) => [
  text('name', 'Name', (p) => p.name),
  ...(chatOf ? [
    choice('state', 'Chat status', (p) => chatOf(p).state, { choices: Object.entries(states).map(([id, [words]]) => [id, words]) }),
    number('chats', 'Chats', (p) => chatOf(p).chats),
    number('waiting', 'Waiting for a reply', (p) => chatOf(p).waiting),
  ] : []),
  choice('role', 'Group', (p) => p.roleType),
  text('title', 'Post', (p) => p.title),
  choice('batch', 'Batch', (p) => p.batch),
  choice('area', 'Area', (p) => p.wing),
  choice('org', 'Organization or lab', (p) => p.org),
  yesNo('mail', 'Has an email', (p) => p.email),
  yesNo('details', 'Details', (p) => !missingDetails(p).length, ['Complete', 'Some missing']),
  text('email', 'Email', (p) => p.email),
];

const lastSent = (m) => m.mail?.sentAt;
export const meetingFields = (now) => [
  text('title', 'Title', (m) => m.title),
  date('at', 'Date and time', (m) => m.startsAt, { up: true }),
  choice('status', 'Status', (m) => meetingStage(m, now), { choices: Object.entries(STAGE_WORDS) }),
  choice('group', 'For', (m) => meetingGroup(m.group)?.name || m.group),
  number('minutes', 'Minutes', (m) => m.minutes),
  yesNo('told', 'Reminder', lastSent, ['Sent', 'Not sent']),
  yesNo('guests', 'Link for guests', (m) => m.guestKey, ['On', 'Off']),
];

/* ---------------------------------------------------------------- feedback */

const STAR_CHOICES = [...STARS].reverse().map((n) => [n, `${n} star${n === 1 ? '' : 's'}`]);
const FEEDBACK_STATES = [['open', 'Open'], ['before', 'Not open yet'], ['closed', 'Closed'], ['gone', 'Deleted event']];

export const feedbackEventFields = [
  text('name', 'Event', (e) => e.name),
  date('at', 'Date', (e) => e.endsAt || ''),
  choice('state', 'Feedback', (e) => (e.gone ? 'gone' : e.state), { choices: FEEDBACK_STATES }),
  number('people', 'Participants', (e) => e.people),
  number('answered', 'Answers', (e) => e.answered),
  number('average', 'Average stars', (e) => e.average),
];

export const feedbackFields = (answers) => [
  date('at', 'Sent on', (a) => a.at),
  choice('stars', 'Stars', (a) => a.rating, { choices: STAR_CHOICES }),
  text('name', 'Name', (a) => a.name),
  rollNumber((a) => a.rollNo),
  choice('team', 'Team', (a) => a.team, { none: 'No team' }),
  yesNo('hidden', 'Name', (a) => a.hidden, ['Hidden', 'Shown']),
  ...answerFields(answers, (a) => a.answers),
];

/* ---------------------------------------------------------------- what is on the website */

const REGISTRATIONS = [['open', 'Open'], ['closed', 'Closed'], ['over', 'Last day passed']];
const firstNumber = (words) => /\d+/.exec(String(words || ''))?.[0];

/** Events of one kind, and the fest events. countOf(e): how many registered */
export const eventFields = ({ now, countOf }) => [
  text('title', 'Name', (e) => e.title),
  date('at', 'Date', (e) => eventTimes(e)?.startsAt, { up: true }),
  choice('status', 'Status', (e) => getEventStatus(e, now), { choices: same(EVENT_STATUSES) }),
  choice('reg', 'Registrations', (e) => registrationState(e, now), { choices: REGISTRATIONS }),
  ...(countOf ? [number('count', 'Registered', countOf)] : []),
  number('fee', 'Fee', (e) => (hasStructuredPricing(e) ? Number(e.standardFee) || 0 : /free/i.test(formatEventFeeBadge(e)) ? 0 : '')),
  choice('venue', 'Venue', (e) => e.venue),
  choice('mode', 'Mode', (e) => e.mode),
  choice('format', 'Kind', (e) => e.format),
  choice('team', 'Team size', (e) => e.teamSize),
  number('seats', 'Seats', (e) => firstNumber(e.capacity)),
  date('until', 'Last day to register', (e) => e.registrationDeadline, { up: true }),
  text('speaker', 'Speaker', (e) => e.speaker),
  text('prize', 'Prizes', (e) => e.prizePool),
  choice('track', 'Track', (e) => e.tracks),
];

export const productFields = ({ statuses, statusOf }) => [
  text('title', 'Name', (p) => p.title),
  choice('category', 'Category', (p) => p.category),
  choice('status', 'Availability', statusOf, { choices: statuses }),
  number('price', 'Price', (p) => p.price),
  yesNo('sale', 'Reduced price', (p) => Number(p.mrp) > Number(p.price)),
  yesNo('discount', 'Member discount', (p) => Object.values(p.planDiscounts || {}).some((r) => r?.mode && r.mode !== 'none')),
  choice('color', 'Color', (p) => p.colors),
  choice('size', 'Size', (p) => p.sizes, { choices: SIZES }),
];

export const announcementFields = [
  text('text', 'Text', (a) => a.text),
  choice('tag', 'Tag', (a) => a.tag, { none: 'No tag' }),
  yesNo('live', 'Status', (a) => a.active !== false, ['Shown in header', 'Hidden']),
  yesNo('link', 'Link', (a) => a.link, ['With a link', 'Without a link']),
];

export const projectFields = [
  text('title', 'Name', (p) => p.title),
  choice('status', 'Status', (p) => p.status),
  choice('year', 'Year', (p) => p.year),
  choice('team', 'Team size', (p) => p.teamSize),
  choice('tech', 'Tech used', (p) => p.stack),
  text('summary', 'Summary', (p) => p.summary),
];

export const planFields = [
  text('name', 'Name', (p) => p.name),
  number('price', 'Price', (p) => p.price),
  choice('year', 'For', (p) => p.year || 'All years'),
  choice('duration', 'Duration', planDuration),
];

/** eventOf(album), dayOf(album) and photosOf(album): what the line shows */
export const albumFields = ({ eventOf, dayOf, photosOf }) => [
  text('title', 'Name', (a) => a.title),
  date('at', 'Date', dayOf),
  number('photos', 'Photos', photosOf),
  yesNo('hidden', 'Status', (a) => !a.hidden, ['Shown', 'Hidden']),
  text('event', 'Event', eventOf),
];

export const pageFields = [
  text('name', 'Name', (p) => p.name),
  yesNo('hidden', 'Status', (p) => !p.hidden, ['Shown', 'Hidden']),
  text('text', 'What is on it', (p) => p.text),
];

export const historyFields = [
  date('at', 'Changed on', (v) => v.id),
  text('what', 'What changed', (v) => v.what || 'Change'),
];
