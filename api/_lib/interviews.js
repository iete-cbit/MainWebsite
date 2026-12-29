/**
 * Executive Board (EB) interviews.
 *
 * Everyone who sent the recruitment form in the current round (see recruitment.js for who may) is
 * interviewed live over a video call by the whole panel. Each team head scores them and recommends a
 * team and a position, and the others on the panel do so together on one scorecard. The top N become the Executive Board, which never has more people than there
 * are seats. Only the EB may buy from the IETE Vault.
 *
 * One `interview` record per applicant per round, id `<round>__<membershipId>`, so a new round
 * starts clean and old rounds stay on record. Settings live in one key.
 * One `evaluation` record per head per applicant, id `<interviewId>__<team>__<personId>`, so heads who
 * save at the same moment never overwrite each other, and one that the others share. When a head does not
 * fill theirs in, one of the two chairs can (`isFill`). It keeps a copy of the form it was filled in on,
 * because every team has its own. (Rounds from before the panel kept scores inside the interview
 * record, on the shared `criteria`; those still count where there are no evaluations.)
 */
import crypto from 'node:crypto';
import { getJSON, setJSON, hdel, hfind, hget, hgetall, hset } from './store.js';
import { KINDS, saveRecord } from './records.js';
import { httpError, clean, inGroups, isEmail, makeId } from './http.js';
import { dueOf, emailsOn, normalizeEmail } from './memberAuth.js';
import { getPublished, getRecentContent } from './content.js';
import { touch } from './live.js';
import { sendInterviewInviteEmail } from './brevo.js';
import {
  CARDS, DEFAULT_POSITIONS, SHARED, TEAM_NAMES, cardName, interviewPanel, marksOf, maxOf, officialForm, openScorecards, topChoice, waitOpensAt,
} from '../../src/utils/interviewPanel.js';
import { busyTimes, dayNumber, isAhead, minutesOf, planInWindows, planInterviews, timeOfDay, windowProblem } from '../../src/utils/interviewPlan.js';
import { CHANCES } from './interviewFlow.js';
import { DEFAULT_QUESTIONS, firstPreference, scorecardFor } from '../../src/utils/recruitment.js';
import { rollOf } from '../../src/utils/duplicates.js';
import { planNameOf } from '../../src/utils/plans.js';
import { currentStudyYear, yearByRoll, yearDoubt, yearName } from '../../src/utils/studyYear.js';
import { normalizeCustomFields } from '../../src/utils/dhyuthi.js';

const EVALUATIONS = 'records:evaluation';
// What was typed on a scorecard but not saved yet, and who is in the waiting room (see interviewRoom.js)
export const DRAFTS = 'records:evaluation_draft';
export const WAITING = 'records:interview_wait';

export const SETTINGS_KEY = 'interviews:settings';

export const DEFAULT_SETTINGS = {
  round: `${new Date().getFullYear()}–${String(new Date().getFullYear() + 1).slice(2)}`,
  ebSeats: 25,
  // The usual interview day: how long each one takes, the minutes after it to decide the marks and the
  // position, when the first one starts, when the last one is over, and the weekdays without any (0 is Sunday)
  minutes: 45,
  gap: 5,
  dayStart: '17:00',
  dayEnd: '22:00',
  offDays: [],
  // Optional: whether first preferences have a time of the day of their own, and which: [{ team, from, to }]
  byTeam: false,
  teamTimes: [],
  // Times follow the interviews by themselves: earlier, later, or on another day (see interviewFlow.js)
  autoTimes: true,
  positions: DEFAULT_POSITIONS,
  // Who lets candidates in and finishes each interview; empty for the usual ones (see moderatorsOf)
  moderators: [],
  resultsPublished: false,
  // The form students send to be interviewed
  recruitment: { open: true, questions: DEFAULT_QUESTIONS },
  // A public Jitsi server that may be shown inside other websites and needs no account
  callServer: 'kmeet.infomaniak.com',
  // The questions on each scorecard: { technical: [{ id, label, max }], events: [...], ..., panel: [...] }
  forms: Object.fromEntries(CARDS.map((c) => [c.id, officialForm(c)])),
  // Only for reading scores from before every team had its own form
  criteria: [
    { id: 'technical', label: 'Technical knowledge', max: 10 },
    { id: 'communication', label: 'Communication', max: 10 },
    { id: 'commitment', label: 'Commitment & availability', max: 10 },
    { id: 'leadership', label: 'Leadership & teamwork', max: 10 },
    { id: 'ideas', label: 'Ideas for the chapter', max: 10 },
  ],
};

/**
 * Whatever changes an interview that is saved already happens one after the other. So nobody saves an old
 * copy over a time that was changed in the meantime.
 */
let last = Promise.resolve();
export function inTurn(work) {
  const mine = last.then(work);
  last = mine.catch(() => {});
  return mine;
}

const STATUSES = ['', 'scheduled', 'done', 'no_show', 'skipped'];
const EB_STATUSES = ['', 'selected', 'not_selected'];

export function roundKey(round) {
  return String(round || 'round').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'round';
}

export async function getSettings() {
  const saved = (await getJSON(SETTINGS_KEY)) || {};
  // Until there were minutes in between, 15 was filled in by the website, not chosen by the admin
  if (saved.gap === undefined && saved.minutes === 15) delete saved.minutes;
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    recruitment: { ...DEFAULT_SETTINGS.recruitment, ...saved.recruitment },
    forms: { ...DEFAULT_SETTINGS.forms, ...saved.forms },
    criteria: saved.criteria?.length ? saved.criteria : DEFAULT_SETTINGS.criteria,
  };
}

function cleanForm(input, team) {
  const list = (Array.isArray(input) ? input : [])
    .map((c) => ({
      id: clean(c.id, 40).replace(/[^a-z0-9-]/gi, '') || `${team.id}-${crypto.randomBytes(3).toString('hex')}`,
      label: clean(c.label, 80),
      max: Math.floor(Number(c.max)),
    }))
    .filter((c) => c.label);
  if (!list.length) throw httpError(400, `Add at least one question to the ${team.name} form.`);
  if (list.length > 12) throw httpError(400, `Use at most 12 questions in the ${team.name} form.`);
  if (list.some((c) => !Number.isFinite(c.max) || c.max < 1 || c.max > 100)) {
    throw httpError(400, `Each question in the ${team.name} form needs a maximum mark between 1 and 100.`);
  }
  if (new Set(list.map((c) => c.id)).size !== list.length) throw httpError(400, `Two questions in the ${team.name} form have the same id.`);
  return list;
}

function cleanPositions(input) {
  const list = (Array.isArray(input) ? input : []).map((p) => clean(p, 60)).filter(Boolean);
  const unique = list.filter((p, i) => list.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i);
  if (!unique.length) throw httpError(400, 'Add at least one position for the Executive Board.');
  if (unique.length > 30) throw httpError(400, 'Use at most 30 positions.');
  return unique;
}

function wholeMinutes(value, name, min, max) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < min || n > max) throw httpError(400, `${name} must be between ${min} and ${max} minutes.`);
  return n;
}
const cleanLength = (value) => wholeMinutes(value, 'Interview length', 5, 120);
const cleanGap = (value) => wholeMinutes(value, 'The time between interviews', 0, 60);

/** Checks how an interview day looks. Whatever is left out is taken from `usual`. */
function cleanTimetable(input, usual) {
  const minutes = cleanLength(input.minutes ?? usual.minutes);
  const gap = cleanGap(input.gap ?? usual.gap);
  const dayStart = clean(input.dayStart ?? usual.dayStart, 5);
  const dayEnd = clean(input.dayEnd ?? usual.dayEnd, 5);
  const [from, to] = [minutesOf(dayStart), minutesOf(dayEnd)];
  if (Number.isNaN(from)) throw httpError(400, 'Pick the time the interviews start.');
  if (Number.isNaN(to)) throw httpError(400, 'Pick the time the interviews must be over.');
  if (from + minutes > to) throw httpError(400, 'Not even one interview fits between the start and the end of the day. Pick a later end.');
  const days = input.offDays ?? usual.offDays;
  const offDays = [...new Set((Array.isArray(days) ? days : []).map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (offDays.length === 7) throw httpError(400, 'Tick at least one day of the week for interviews.');
  return { minutes, gap, dayStart, dayEnd, offDays };
}

/** The times of the day kept for first preferences: `changes` over the `saved` ones. One without times has none any more. */
function mergeTeamTimes(saved, changes) {
  const list = (Array.isArray(changes) ? changes : [])
    .map((t) => ({ team: clean(t?.team, 200), from: clean(t?.from, 5), to: clean(t?.to, 5) }))
    .filter((t) => t.team);
  return [...saved.filter((t) => !list.some((c) => c.team === t.team)), ...list.filter((t) => t.from || t.to)].slice(0, 40);
}

export async function saveSettings(input = {}) {
  const current = await getSettings();
  const next = { ...current };
  if (input.round !== undefined) {
    next.round = clean(input.round, 40);
    if (!next.round) throw httpError(400, 'Give the round a name, for example 2026–27.');
  }
  if (input.ebSeats !== undefined) {
    const n = Math.floor(Number(input.ebSeats));
    if (!Number.isFinite(n) || n < 1 || n > 200) throw httpError(400, 'Executive Board seats must be between 1 and 200.');
    next.ebSeats = n;
  }
  if (['minutes', 'gap', 'dayStart', 'dayEnd', 'offDays'].some((key) => input[key] !== undefined)) {
    Object.assign(next, cleanTimetable(input, current));
  }
  if (input.byTeam !== undefined) next.byTeam = Boolean(input.byTeam);
  if (input.autoTimes !== undefined) next.autoTimes = Boolean(input.autoTimes);
  if (input.teamTimes !== undefined) next.teamTimes = mergeTeamTimes(current.teamTimes, input.teamTimes);
  if (input.moderators !== undefined) {
    next.moderators = [...new Set((Array.isArray(input.moderators) ? input.moderators : []).map((id) => clean(id, 80)).filter(Boolean))].slice(0, 20);
  }
  if (input.positions !== undefined) next.positions = cleanPositions(input.positions);
  if (input.callServer !== undefined) {
    const host = clean(input.callServer, 120).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '') || DEFAULT_SETTINGS.callServer;
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) throw httpError(400, 'Write the video call server like kmeet.infomaniak.com.');
    next.callServer = host;
  }
  if (input.resultsPublished !== undefined) next.resultsPublished = Boolean(input.resultsPublished);
  if (input.recruitment !== undefined) {
    const { open = current.recruitment.open, questions = current.recruitment.questions } = input.recruitment || {};
    const list = normalizeCustomFields(questions);
    if (!list.length) throw httpError(400, 'Add at least one question to the recruitment form.');
    const empty = list.find((q) => q.type === 'select' && !q.options.length);
    if (empty) throw httpError(400, `Add the options for "${empty.label}" in the recruitment form.`);
    next.recruitment = { open: Boolean(open), questions: list };
  }
  if (input.forms !== undefined) {
    next.forms = { ...current.forms };
    for (const team of CARDS) if (input.forms?.[team.id] !== undefined) next.forms[team.id] = cleanForm(input.forms[team.id], team);
  }
  await setJSON(SETTINGS_KEY, next);
  touch('rows');
  return next;
}

const slotEnd = (row, settings) => new Date(row.slotAt).getTime() + (row.minutes || settings.minutes) * 60 * 1000;

/**
 * An interview in the interview room is done once the moderator finishes it. One that never was there,
 * because the admin filled in the marks, is done once every scorecard is filled in, or once its time is
 * over and one of them is.
 */
export function statusOf(row, evaluations, panel, settings) {
  if (!evaluations.length || row.startedAt || row.status === 'done' || row.status === 'skipped') return row.status || '';
  if (row.status === 'no_show') return 'done';
  return !openScorecards(panel, evaluations).length || !row.slotAt || Date.now() > slotEnd(row, settings) ? 'done' : row.status || '';
}

export async function loadPanel() {
  const { content } = await getPublished();
  return interviewPanel(content);
}

export const evaluationsOf = (interviewId) => hfind(EVALUATIONS, 'interviewId', interviewId);
export const evaluationsInRound = (settings) => hfind(EVALUATIONS, 'round', roundKey(settings.round));

/** Saves a board row without the parts that are worked out when it is read. */
async function saveRow({ unsaved, evaluations, recruitment, member, ...row }) {
  const saved = await saveRecord(row);
  touch('rows');
  return saved;
}

export function averageScore(rec, criteria) {
  const own = rec?.evaluations || [];
  const sheets = (own.length ? own : Object.values(rec?.scores || {})).filter((s) => s && s.marks);
  if (!sheets.length) return null;
  // Each head's marks as a share of their own form, so every team counts the same
  const share = ({ marks, form = criteria }) => (marksOf(form, marks) / (maxOf(form) || 1)) * 100;
  const avg = sheets.reduce((s, sheet) => s + share(sheet), 0) / sheets.length;
  return Math.round(avg * 10) / 10;
}

export function safeCustomer(c = {}) {
  return {
    name: clean(c.sscName || c.name, 100),
    rollNo: clean(c.rollNo, 30),
    email: clean(c.email, 120).toLowerCase(),
    officialEmail: clean(c.officialEmail, 120).toLowerCase(),
    ...(c.formEmail && { formEmail: clean(c.formEmail, 120).toLowerCase() }),
    ...(c.otherEmails?.length && { otherEmails: c.otherEmails }),
    phone: clean(c.phone, 20),
    year: clean(c.year, 20),
    branch: clean(c.branch, 30),
    section: clean(c.section, 20),
    wing: clean(c.wing, 80),
  };
}

/** Rejected, cancelled, or not accepted any more: not on the board until the membership is accepted again. */
const lostMembership = (app) =>
  Boolean(app) && (app.hqStatus === 'rejected' || app.hqStatus === 'in_process' || Boolean(app.stoppedAt) || app.status === 'pending' || app.status === 'cancelled');

/** An accepted member who sent the recruitment form, with their interview, if it was saved before. */
function candidateRow(key, form, app, existing, plans) {
  const planName = planNameOf({ planId: app?.planId, planName: form.planName }, plans);
  return {
    ...(existing || {
      id: `${key}__${form.candidateId}`,
      kind: 'interview',
      round: key,
      candidateId: form.candidateId,
      source: 'application',
      // The membership has the newest email; the form has the year they are in now
      customer: { ...safeCustomer(app?.customer || form.customer), year: form.customer?.year || '' },
      planName,
      appliedAt: form.submittedAt,
      status: '',
      scores: {},
      ebStatus: '',
      unsaved: true,
    }),
    recruitment: { submittedAt: form.submittedAt, answers: form.answers || [] },
    member: {
      id: form.candidateId, planName, acceptedAt: app?.acceptedAt || '', ieteMemberId: app?.ieteMemberId || '',
      year: yearName(app ? currentStudyYear(app) : 0) || form.customer?.year || '', // the year they are in today
      yearDoubt: app ? yearDoubt(app) : '',
    },
  };
}

const onBoardWithoutForm = (rec, app) => rec.source === 'manual' || (rec.ebStatus === 'selected' && !lostMembership(app));

/**
 * Everyone in this round: the candidates, plus Executive Board members who are not candidates
 * (added by hand, or chosen before there was a recruitment form). Returns one row per person.
 *
 * A candidate is an accepted member who sent the recruitment form, and only their row has
 * `recruitment`. Nobody else can be given a time, join a call, be evaluated or be ranked.
 * `waiting` receives the forms whose membership is not decided yet.
 */
export async function loadBoard(settings, waiting = []) {
  const key = roundKey(settings.round);
  const [apps, forms, records, evaluations, panel, { membershipPlans }] = await Promise.all([
    hgetall(KINDS.membership),
    hfind(KINDS.recruitment, 'round', key),
    hgetall(KINDS.interview),
    evaluationsInRound(settings),
    loadPanel(),
    getRecentContent(),
  ]);
  const appOf = new Map(apps.map((a) => [a.id, a]));
  const mine = new Map(records.filter((r) => r.round === key).map((r) => [r.candidateId, r]));

  const rows = [];
  for (const form of forms) {
    const app = appOf.get(form.candidateId);
    const existing = mine.get(form.candidateId);
    mine.delete(form.candidateId);
    // Members added straight to the active list have no application
    if (app && app.hqStatus !== 'accepted') {
      if (app.hqStatus !== 'rejected' && app.status !== 'cancelled') waiting.push(form);
      continue;
    }
    rows.push(candidateRow(key, form, app, existing, membershipPlans));
  }
  for (const rec of mine.values()) if (onBoardWithoutForm(rec, appOf.get(rec.candidateId))) rows.push(rec);
  return rows.map((row) => {
    const own = evaluations.filter((e) => e.interviewId === row.id);
    return { ...row, evaluations: own, status: statusOf(row, own, panel, settings) };
  });
}

/** What the admin screen needs, with the average and rank filled in. */
export function boardView(rows, settings) {
  const scored = rows
    .map((r) => ({
      ...r,
      score: averageScore(r, settings.criteria),
    }))
    .map(({ unsaved, ...r }) => r);
  const ranked = scored
    .filter((r) => r.recruitment && r.score !== null && r.status !== 'skipped')
    .sort((a, b) => b.score - a.score || String(a.slotAt || '').localeCompare(String(b.slotAt || '')));
  ranked.forEach((r, i) => {
    r.rank = i + 1;
  });
  return scored;
}

const notInRound = () => httpError(404, 'This applicant is not in the current interview round.');

function rowIn(rows, candidateId) {
  const row = rows.find((r) => r.candidateId === String(candidateId || ''));
  if (!row) throw notInRound();
  return row;
}

/** The same, but only for someone who can be interviewed: there is no interview without a recruitment form. */
function mustBeCandidate(row) {
  if (!row.recruitment) throw httpError(400, `${row.customer?.name || 'This person'} has not sent the recruitment form, so there is no interview.`);
  return row;
}

/** One candidate as on the board, without reading everybody else. */
export async function getCandidate(settings, candidateId) {
  const key = roundKey(settings.round);
  const id = `${key}__${String(candidateId || '')}`;
  const [app, form, existing, evaluations, content] = await Promise.all([
    hget(KINDS.membership, String(candidateId || '')), hget(KINDS.recruitment, id), hget(KINDS.interview, id), evaluationsOf(id),
    // Waiting candidates ask for this all the time, and it only decides whether everyone has scored them
    getRecentContent(),
  ]);
  if (form?.candidateId ? app && app.hqStatus !== 'accepted' : !existing?.candidateId || !onBoardWithoutForm(existing, app)) throw notInRound();
  const row = mustBeCandidate(form?.candidateId ? candidateRow(key, form, app, existing, content.membershipPlans) : existing);
  return { ...row, evaluations, status: statusOf(row, evaluations, interviewPanel(content), settings) };
}

/** The candidate is let into the interview room for the first time, or the moderator finished the interview. */
export const startInterview = (row) => saveRow({ ...row, startedAt: row.startedAt || new Date().toISOString() });
export const finishInterview = (row, by) => saveRow({ ...row, status: 'done', finishedAt: new Date().toISOString(), finishedBy: by });

/**
 * The admin gives a row its interview time, or takes it away when there is no `ms`.
 * notEarlier: by itself this time may only become later, for a student who cannot come before
 */
function setSlot(row, ms, minutes, notEarlier = false) {
  const slotAt = ms ? new Date(ms).toISOString() : '';
  const isNew = row.slotAt !== slotAt;
  // The student has to be told about any change
  if (isNew || row.minutes !== minutes) Object.assign(row, { notifiedAt: '', toTell: false, missed: 0 });
  row.slotAt = slotAt;
  row.earliest = notEarlier ? slotAt : '';
  if (!ms) {
    if (row.status === 'scheduled') row.status = '';
    return row;
  }
  row.minutes = minutes;
  // Also someone who was skipped or did not join: with a time they are interviewed after all
  if (row.status !== 'done') row.status = 'scheduled';
  else if (isNew && ms > Date.now()) {
    // A finished interview is held once more. The marks stay, and can be changed then.
    Object.assign(row, { status: 'scheduled', startedAt: row.startedAt || new Date().toISOString(), finishedAt: '', finishedBy: '' });
  }
  return row;
}

// A student hears about another time by email when it differs this much from the one they were told
const TELL_MS = 15 * 60 * 1000;
const isFarOff = (a, b) => dayNumber(a) !== dayNumber(b) || Math.abs(new Date(a) - new Date(b)) >= TELL_MS;

/**
 * Saves the times that changed by themselves: `moves` is Map(row => ms), and `missed` whoever did not come
 * in their turn. `toTell` marks those who know an older time by email, and have to get this one.
 */
export async function saveMoves({ moves, missed }) {
  const now = new Date().toISOString();
  for (const [row, ms] of moves) {
    const isOtherDay = dayNumber(ms) !== dayNumber(row.slotAt);
    if (row.notifiedAt || row.toTell) {
      row.notifiedSlot = row.notifiedSlot || row.slotAt;
      row.toTell = isFarOff(ms, row.notifiedSlot);
      row.notifiedAt = row.toTell ? '' : row.notifiedAt || now;
    }
    row.slotAt = new Date(ms).toISOString();
    if (isOtherDay) row.earliest = '';
  }
  const rows = new Set(moves.keys());
  if (missed) {
    missed.missed = (missed.missed || 0) + 1;
    rows.delete(missed);
    rows.add(missed.missed < CHANCES ? missed : { ...inStatus(missed, 'no_show'), missed: missed.missed });
  }
  await inGroups([...rows], 10, saveRow);
}

function someOf(ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
  if (!list.length) throw httpError(400, 'Choose at least one candidate.');
  if (list.length > 200) throw httpError(400, 'Choose at most 200 candidates at a time.');
  return list;
}

/** The candidates behind `ids`, in that order. One wrong id refuses them all, so nothing is half done. */
function candidatesIn(rows, ids) {
  const list = someOf(ids);
  const byId = new Map(rows.filter((r) => r.recruitment).map((r) => [r.candidateId, r]));
  if (list.some((id) => !byId.has(id))) {
    throw httpError(400, 'Only accepted members who sent the recruitment form can have an interview. Refresh this page and choose again.');
  }
  return list.map((id) => byId.get(id));
}

// The admin may press the button a moment after the first interview should have started
const LATE_MS = 5 * 60 * 1000;

/**
 * Gives a list of candidates their times, in the order of `ids`: the first one at `start`, the next one
 * after `minutes` and `gap`. With `until` (like '22:00') the rest goes on at the same time on the next
 * day that is not in `offDays`, around the interviews that already have a time, and these values are
 * filled in the next time. Without it they simply follow each other.
 *
 * With `byTeam` too, those whose first preference is in `teamTimes` ([{ team, from, to }]) are only
 * interviewed at that time of the day. `busyId` is who is in the interview room now.
 */
export async function scheduleMany(settings, { ids, start, minutes, gap = 0, until = '', offDays, byTeam, teamTimes }, busyId = '') {
  const first = new Date(start).getTime();
  if (!Number.isFinite(first)) throw httpError(400, 'Pick the date and time of the first interview.');
  if (first < Date.now() - LATE_MS) throw httpError(400, 'The start time is already over. Pick a later one.');
  const day = until
    ? cleanTimetable({ minutes, gap, dayStart: timeOfDay(first), dayEnd: until, offDays }, settings)
    : { minutes: cleanLength(minutes ?? settings.minutes), gap: cleanGap(gap) };

  const rows = await loadBoard(settings);
  const chosen = candidatesIn(rows, ids);
  const inside = chosen.find((r) => r.id === busyId);
  if (inside) throw httpError(409, `${nameOf(inside)} is in the interview room now, so their time cannot be changed.`);
  const plan = { start: first, minutes: day.minutes, gap: day.gap };
  let times;
  if (until) {
    const others = rows.filter((r) => !chosen.includes(r));
    const kept = byTeam ? mergeTeamTimes(settings.teamTimes, teamTimes) : [];
    const windows = chosen.map((row) => kept.find((t) => t.team === firstPreference(row)) || null);
    for (const w of new Set(windows.filter(Boolean))) {
      const problem = windowProblem(w, day);
      if (problem) throw httpError(400, `${w.team}: ${problem}`);
    }
    times = planInWindows({ ...plan, windows, until: day.dayEnd, offDays: day.offDays, busy: busyTimes(others, settings.minutes) }).filter(Boolean);
  } else times = planInterviews({ ...plan, count: chosen.length });
  if (times.length < chosen.length) {
    throw httpError(400, `Only ${times.length} of ${chosen.length} interviews fit within a year. Pick a later end of the day or shorter interviews.`);
  }
  await inGroups(chosen.map((row, i) => setSlot(row, times[i], day.minutes)), 10, saveRow);
  if (until) await saveSettings({ ...day, ...(byTeam !== undefined && { byTeam }), ...(byTeam && { teamTimes }) });
}

/** One interview by hand. Without `slotAt` its time is taken away. */
export async function scheduleOne(settings, { id, slotAt, minutes, notEarlier }) {
  const row = await getCandidate(settings, id);
  if (!slotAt) return saveRow(setSlot(row, 0, row.minutes));
  const ms = new Date(slotAt).getTime();
  if (!Number.isFinite(ms)) throw httpError(400, 'Pick a valid date and time.');
  return saveRow(setSlot(row, ms, cleanLength(minutes || row.minutes || settings.minutes), Boolean(notEarlier)));
}

const nameOf = (row) => row.customer?.name || row.candidateId;

/**
 * Gives many candidates other times at once: `times` is [{ id, slotAt, minutes }]. Two can swap, because
 * only the end result counts: nobody may be at the same time as somebody else then. One wrong time refuses
 * them all. `busyId` is who is in the interview room now, and `notEarlier` as in setSlot.
 */
export async function rearrange(settings, { times, notEarlier }, busyId = '') {
  const list = Array.isArray(times) ? times : [];
  const rows = await loadBoard(settings);
  const chosen = candidatesIn(rows, list.map((t) => t?.id));
  if (chosen.length !== list.length) throw httpError(400, 'Someone is in this list twice. Refresh this page and try again.');
  chosen.forEach((row, i) => {
    if (row.id === busyId) throw httpError(409, `${nameOf(row)} is in the interview room now, so their time cannot be changed.`);
    if (row.status === 'done') throw httpError(409, `The interview of ${nameOf(row)} is finished. Refresh this page to see it.`);
    const minutes = cleanLength(list[i].minutes || row.minutes || settings.minutes);
    const ms = new Date(list[i].slotAt || NaN).getTime();
    if (!Number.isFinite(ms)) throw httpError(400, `Pick a time for ${nameOf(row)}.`);
    if (ms + minutes * 60000 < Date.now()) throw httpError(400, `The new time of ${nameOf(row)} is already over. Pick a later one.`);
    setSlot(row, ms, minutes, Boolean(notEarlier));
  });
  const taken = rows.flatMap((row) => busyTimes([row], settings.minutes).map((time) => ({ ...time, row }))).sort((a, b) => a.from - b.from);
  taken.forEach((a, i) => {
    const b = taken.slice(i + 1).find((x) => x.from < a.to && (chosen.includes(a.row) || chosen.includes(x.row)));
    if (b) throw httpError(409, `${nameOf(a.row)} and ${nameOf(b.row)} would be at the same time (${formatSlotIST(b.row.slotAt)}). Nothing was changed. Refresh this page and try again.`);
  });
  await inGroups(chosen, 10, saveRow);
}

/**
 * Emails students their interview time: those in `ids`, or everyone who was not told yet.
 * → { sent, failed: [names] }. Whoever could not be emailed stays on the list of emails to send.
 */
export async function emailTimes(settings, ids, portalUrl) {
  const board = await loadBoard(settings);
  const chosen = ids ? candidatesIn(board, ids) : board.filter((r) => r.recruitment && !r.notifiedAt);
  const failed = [];
  const due = chosen.filter((r) => isAhead(r, settings.minutes));
  await inGroups(due, 5, async (row) => {
    const ok = await sendInterviewInviteEmail(row, {
      when: formatSlotIST(row.slotAt),
      // They were told another time before
      was: row.notifiedSlot && row.notifiedSlot !== row.slotAt ? formatSlotIST(row.notifiedSlot) : '',
      minutes: row.minutes || settings.minutes,
      round: settings.round,
      portalUrl,
      canMove: settings.autoTimes,
    });
    if (ok) await inTurn(() => noteTold(row));
    else failed.push(nameOf(row));
  });
  return { sent: due.length - failed.length, failed };
}

/** They know this time now, unless it was changed again while the email was on its way. */
async function noteTold({ id, slotAt }) {
  const row = await hget(KINDS.interview, id);
  if (!row) return;
  const isTold = row.slotAt === slotAt || (row.toTell && !isFarOff(row.slotAt, slotAt));
  await saveRow({ ...row, notifiedSlot: slotAt, ...(isTold && { notifiedAt: new Date().toISOString(), toTell: false }) });
}

/** Their email could not be sent, so the admin has to tell them. */
export const giveUpTelling = (id) => inTurn(async () => {
  const row = await hget(KINDS.interview, id);
  if (row?.toTell) await saveRow({ ...row, toTell: false });
});

const seatsTaken = (rows) => rows.filter((r) => r.ebStatus === 'selected').length;

/** The Executive Board never gets more people than it has seats, however they are put on it. */
function needsFreeSeats(settings, rows, wanted = 1) {
  const free = settings.ebSeats - seatsTaken(rows);
  if (wanted <= free) return;
  throw httpError(400, free > 0
    ? `Only ${free} of the ${settings.ebSeats} seats on the Executive Board ${free === 1 ? 'is' : 'are'} free. Choose fewer people, or change the number of seats under Settings.`
    : `The Executive Board is full: all ${settings.ebSeats} seats are taken. Take someone off the board first, or change the number of seats under Settings.`);
}

/** A row in the status the admin chose, whatever it was before. The form and the marks stay. */
function inStatus(row, status) {
  if (!status) setSlot(row, 0, row.minutes);
  const now = new Date().toISOString();
  const over = status === 'done';
  return {
    ...row, status,
    finishedAt: over ? row.finishedAt || now : '',
    finishedBy: over ? row.finishedBy || 'Admin' : '',
    // Someone with marks counts as interviewed, so that statusOf keeps to this status
    startedAt: row.evaluations.length ? row.startedAt || now : '',
    missed: 0,
  };
}

/**
 * The admin decides how it stands with these people: their interview (`status`, '' being without a time)
 * or their place on the Executive Board (`ebStatus`). One wrong id refuses them all. → their rows
 */
export async function setStatuses(settings, { ids, status, ebStatus }) {
  const rows = await loadBoard(settings);
  if (ebStatus !== undefined) {
    if (!EB_STATUSES.includes(ebStatus)) throw httpError(400, 'Invalid Executive Board status.');
    // Also those without a recruitment form, who only have a place on the board
    const chosen = someOf(ids).map((id) => rowIn(rows, id)).filter((row) => row.ebStatus !== ebStatus);
    if (ebStatus === 'selected') needsFreeSeats(settings, rows, chosen.length);
    return inGroups(chosen, 10, (row) => saveRow({ ...row, ebStatus }));
  }
  if (!STATUSES.includes(status)) throw httpError(400, 'Invalid interview status.');
  const chosen = candidatesIn(rows, ids);
  const without = status === 'scheduled' ? chosen.filter((row) => !row.slotAt).map(nameOf) : [];
  if (without.length) throw httpError(400, `No interview time yet: ${without.join(', ')}. Set a time, and they are scheduled.`);
  return inGroups(chosen, 10, (row) => saveRow(inStatus(row, status)));
}

/** Someone's post and team on the Executive Board, or a note about them. */
export const updateRow = (settings, change) => inTurn(() => changeRow(settings, change));

async function changeRow(settings, { id, patch = {} }) {
  const row = rowIn(await loadBoard(settings), id);
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'ebRole') {
      row.ebRole = clean(value, 60);
    } else if (key === 'team') {
      const team = clean(value, 60);
      if (team && !TEAM_NAMES.includes(team)) throw httpError(400, 'Choose one of the teams.');
      row.team = team;
    } else if (key === 'note') {
      row.note = clean(value, 500);
    } else {
      throw httpError(400, `Cannot change ${key}.`);
    }
  }
  return saveRow(row);
}

/**
 * Every head has a scorecard of their own for each candidate. The others share one, whoever writes on it.
 * `isFill`: one of the two chairs writes it because the head has not (see writerOf in interviewRoom.js).
 */
export const sharedId = (interviewId) => `${interviewId}__${SHARED.id}`;
export const evaluationId = (row, person) =>
  (person.cardId === SHARED.id ? sharedId(row.id) : `${row.id}__${person.cardId}__${person.isFill ? 'fill' : person.id}`);

/** Checks and saves what `person` thinks of an applicant. `form` is the one the marks were given on, `isGeneral` when that is not their own team's. */
async function storeEvaluation(settings, row, person, { form, isGeneral }, { marks, comment, team, position }, more = {}) {
  if (Object.keys(marks || {}).some((key) => !form.some((c) => c.id === key))) {
    throw httpError(400, `These marks are not on the ${isGeneral ? 'general' : person.card} form, which is the one for this candidate. Refresh this page and fill it in again.`);
  }
  const cleanMarks = {};
  for (const c of form) {
    const raw = marks?.[c.id];
    if (raw === '' || raw === undefined || raw === null) throw httpError(400, `Give a mark for "${c.label}".`);
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > c.max) throw httpError(400, `"${c.label}" must be between 0 and ${c.max}.`);
    cleanMarks[c.id] = n;
  }
  const recordId = evaluationId(row, person);
  const earlier = row.evaluations.find((e) => e.id === recordId);
  const bestTeam = clean(team, 60);
  if (!TEAM_NAMES.includes(bestTeam)) throw httpError(400, 'Choose the team that suits this candidate best.');
  // One that was taken off the list later can stay
  const bestPosition = clean(position, 60);
  if (!settings.positions.includes(bestPosition) && !(bestPosition && bestPosition === earlier?.position)) {
    throw httpError(400, 'Choose the position that suits this candidate best.');
  }
  const now = new Date().toISOString();
  if (row.unsaved) await saveRow(row);
  const evaluation = {
    id: recordId,
    kind: 'evaluation',
    interviewId: row.id,
    round: row.round,
    candidateId: row.candidateId,
    personId: person.id,
    by: person.name,
    title: person.title,
    forTeam: person.cardId,
    form,
    marks: cleanMarks,
    comment: clean(comment, 600),
    team: bestTeam,
    position: bestPosition,
    createdAt: earlier?.createdAt || now,
    updatedAt: now,
    ...(isGeneral && { isGeneral: true }),
    ...(person.isFill && { isFill: true }),
    ...more,
  };
  await hset(EVALUATIONS, recordId, evaluation);
  // The head's own scorecard takes the place of the one that was filled in for them
  const fill = !person.isFill && row.evaluations.find((e) => e.isFill && e.forTeam === person.cardId);
  if (fill) await hdel(EVALUATIONS, fill.id);
  touch();
  return evaluation;
}

/**
 * The scorecard `person` fills in for one applicant: their own team's, or the shared one (interviewRoom.js
 * decides who may write on that). `person` comes from the sign-in and the form from what the applicant chose,
 * never from the request, so nobody can score as someone else or on another form.
 */
export async function saveEvaluation(settings, person, input) {
  const row = await getCandidate(settings, input.id);
  if (row.status === 'done') throw httpError(409, 'This interview is finished, so its marks cannot be changed here any more.');
  if (person.email && ownsRow(row, normalizeEmail(person.email))) throw httpError(403, 'You cannot evaluate yourself.');
  if (row.status === 'skipped' || (!row.slotAt && !row.status)) throw httpError(400, 'This interview is not scheduled yet.');
  if (person.isFill && row.evaluations.some((e) => e.forTeam === person.cardId && !e.isFill)) {
    throw httpError(409, `The ${person.card} head has saved this scorecard now, so theirs counts.`);
  }
  return storeEvaluation(settings, row, person, scorecardFor(settings.forms, person.cardId, row.recruitment?.answers), input);
}

/**
 * The admin corrects an evaluation (`evaluationId`), or fills in the scorecard of someone on the panel
 * (`personId`) that is still empty. `byAdmin` stays on it until that person saves it again.
 */
export async function saveEvaluationAsAdmin(settings, input) {
  const row = await getCandidate(settings, input.id);
  const saved = row.evaluations.find((e) => e.id === input.evaluationId);
  if (input.evaluationId) {
    if (!saved) throw httpError(404, 'This evaluation is not there any more. Refresh this page.');
    const person = { id: saved.personId, name: saved.by, title: saved.title, cardId: saved.forTeam, card: cardName(saved.forTeam), isFill: saved.isFill };
    // On the form it was filled in on, also when the questions or the applicant's choices were changed since
    return storeEvaluation(settings, row, person, saved, input, { byAdmin: true });
  }
  if (row.status === 'skipped') throw httpError(400, 'This candidate is skipped. Bring them back first.');
  const person = (await loadPanel()).find((p) => p.id === input.personId);
  if (!person) throw httpError(400, 'Only someone on the interview panel can have a scorecard. Check their post under People.');
  if (row.evaluations.some((e) => e.id === evaluationId(row, person))) throw httpError(409, `The ${person.card} scorecard has just been saved. Refresh this page to see it.`);
  return storeEvaluation(settings, row, person, scorecardFor(settings.forms, person.cardId, row.recruitment?.answers), input, { byAdmin: true });
}

export async function deleteEvaluation(settings, input) {
  const row = await getCandidate(settings, input.id);
  if (!row.evaluations.some((e) => e.id === input.evaluationId)) throw httpError(404, 'This evaluation is not there any more. Refresh this page.');
  await hdel(EVALUATIONS, input.evaluationId);
  touch();
}

/**
 * Deletes what belongs to someone's Executive Board recruitment: the marks, the interview and the form.
 * Of one round, or of every round when their membership is deleted. The form goes last, so a delete
 * that stops halfway leaves them in the list and can be pressed again.
 */
export const deleteRecruitmentOf = (candidateId, round = '') => inTurn(() => deleteAllOf(candidateId, round));

async function deleteAllOf(candidateId, round) {
  let deleted = 0;
  for (const [collection, records] of await recruitmentOf(candidateId)) {
    const mine = records.filter((r) => !round || r.round === round);
    await Promise.all(mine.map((r) => hdel(collection, r.id)));
    deleted += mine.length;
  }
  for (const collection of [DRAFTS, WAITING]) {
    const mine = (await hfind(collection, 'candidateId', candidateId)).filter((r) => !round || r.round === round);
    await Promise.all(mine.map((r) => hdel(collection, r.id)));
  }
  touch('forms');
  return deleted > 0;
}

const recruitmentOf = (candidateId) =>
  Promise.all([EVALUATIONS, KINDS.interview, KINDS.recruitment].map(async (c) => [c, await hfind(c, 'candidateId', candidateId)]));

/** How much of someone's recruitment is saved, in all rounds: { marks, interviews, forms } */
export async function recruitmentRecordsOf(candidateId) {
  const [marks, interviews, forms] = (await recruitmentOf(candidateId)).map(([, records]) => records.length);
  return { marks, interviews, forms };
}

export async function deleteCandidates(settings, ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))];
  if (!list.length) throw httpError(400, 'Tick at least one person to delete.');
  if (list.length > 200) throw httpError(400, 'Please delete up to 200 people at a time.');
  const gone = await inGroups(list, 5, (id) => deleteRecruitmentOf(id, roundKey(settings.round)));
  return { deleted: gone.filter(Boolean).length };
}

/**
 * Gives the seats to the highest scores and marks everyone else who was scored as not selected.
 * Board members without a score, such as those added by hand, keep their seat.
 */
export const selectTop = (settings, seats) => inTurn(() => giveSeats(settings, seats));

async function giveSeats(settings, seats) {
  const n = Math.floor(Number(seats) || settings.ebSeats);
  if (n < 1 || n > 200) throw httpError(400, 'Executive Board seats must be between 1 and 200.');
  const rows = await loadBoard(settings);
  const ranked = boardView(rows, settings).filter((r) => r.rank).sort((a, b) => a.rank - b.rank).map((r) => r.candidateId);
  if (!ranked.length) throw httpError(400, 'Nobody has been scored yet.');
  const kept = seatsTaken(rows.filter((r) => !ranked.includes(r.candidateId)));
  if (kept >= n) throw httpError(400, `All ${n} seats are taken by people without a score. Take someone off the board first, or use more seats.`);
  const chosen = ranked.slice(0, n - kept);
  const changes = rows
    .filter((r) => ranked.includes(r.candidateId))
    .map((row) => ({ row, ebStatus: chosen.includes(row.candidateId) ? 'selected' : 'not_selected' }))
    .filter(({ row, ebStatus }) => row.ebStatus !== ebStatus);
  await inGroups(changes, 10, ({ row, ebStatus }) => saveRow({ ...row, ebStatus }));
  if (n !== settings.ebSeats) await saveSettings({ ebSeats: n });
  return { selected: chosen.length, kept, scored: ranked.length };
}

/** Gives everyone selected the team and the position with the most votes, where they have none yet. */
export const assignTeams = (settings) => inTurn(() => fillTeams(settings));

async function fillTeams(settings) {
  const rows = (await loadBoard(settings)).filter((r) => r.ebStatus === 'selected' && r.evaluations.length && !(r.team && r.ebRole));
  const filled = rows.map((row) => ({
    ...row,
    team: row.team || topChoice('team', row.evaluations),
    ebRole: row.ebRole || topChoice('position', row.evaluations),
  }));
  const changed = filled.filter((row, i) => row.team !== (rows[i].team || '') || row.ebRole !== (rows[i].ebRole || ''));
  await inGroups(changed, 10, saveRow);
  return { placed: changed.length, undecided: filled.filter((r) => !(r.team && r.ebRole)).length };
}

/** Puts someone on the Executive Board who did not apply through the website (e.g. an existing office bearer). */
export async function addManualMember(settings, body = {}) {
  const customer = {
    name: clean(body.name, 100),
    rollNo: clean(body.rollNo, 30).toUpperCase(),
    email: clean(body.email, 120).toLowerCase(),
    officialEmail: '',
    phone: clean(body.phone, 20),
    year: clean(body.year, 20) || yearByRoll(body.rollNo),
    branch: clean(body.branch, 30),
    section: '',
    wing: '',
  };
  if (!customer.name) throw httpError(400, 'Enter their name.');
  if (!isEmail(customer.email)) throw httpError(400, 'Enter the email they sign in to the website with.');
  const rows = await loadBoard(settings);
  const roll = rollOf(customer.rollNo);
  const known = rows.find((r) => ownsRow(r, customer.email) || (roll && rollOf(r.customer?.rollNo) === roll));
  // Someone added by hand earlier who left the board can come back
  if (known && (known.source !== 'manual' || known.ebStatus === 'selected')) {
    throw httpError(400, `${known.customer?.name || 'Someone'} is already on the interview board with this email or roll number. Mark them as Executive Board there.`);
  }
  needsFreeSeats(settings, rows);
  const key = roundKey(settings.round);
  const candidateId = known?.candidateId || makeId('EB');
  return saveRecord({
    id: `${key}__${candidateId}`,
    kind: 'interview',
    round: key,
    candidateId,
    source: 'manual',
    customer,
    appliedAt: new Date().toISOString(),
    status: 'skipped',
    scores: {},
    ebStatus: 'selected',
    ebRole: clean(body.ebRole, 60),
    createdAt: new Date().toISOString(),
  });
}

/** Whether this candidate still has to pay a part of their membership (dues.js). */
export const owesFee = async (candidateId) =>
  Boolean(dueOf((await hget(KINDS.membership, candidateId)) || (await hget(KINDS.activeMember, candidateId))));

export const ownsRow = (rec, email) => emailsOn(rec).includes(email);

/**
 * The signed-in student's interview in the current round, as the portal shows it.
 * The Executive Board result only appears once the panel publishes it.
 */
export async function studentInterview(email) {
  const who = normalizeEmail(email);
  if (!who) return null;
  const settings = await getSettings();
  const key = roundKey(settings.round);
  const records = await hgetall(KINDS.interview);
  const mine = records.filter((r) => r.round === key && ownsRow(r, who));
  const apps = await Promise.all(mine.map((r) => hget(KINDS.membership, r.candidateId)));
  const own = mine.filter((r, i) => !lostMembership(apps[i]));
  if (!own.length) return null;
  const forms = new Set((await hfind(KINDS.recruitment, 'round', key)).map((f) => f.id));
  const sent = own.find((r) => forms.has(r.id));
  // Without a recruitment form there is no interview, only a place on the Executive Board
  const rec = sent || own.find((r) => r.ebStatus === 'selected');
  if (!rec) return null;
  if (!sent) rec.slotAt = '';
  const evaluations = await evaluationsOf(rec.id);
  const status = statusOf(rec, evaluations, await loadPanel(), settings);
  const published = Boolean(settings.resultsPublished);
  const isEB = published && rec.ebStatus === 'selected';
  if (!rec.slotAt && !isEB && !(published && rec.ebStatus)) return null;
  return {
    round: settings.round,
    slotAt: rec.slotAt || '',
    minutes: rec.minutes || settings.minutes,
    opensAt: rec.slotAt ? new Date(waitOpensAt(rec.slotAt, records.filter((r) => r.round === key && forms.has(r.id)))).toISOString() : '',
    status,
    joinUrl: rec.slotAt && status === 'scheduled' ? `/interview/${encodeURIComponent(rec.candidateId)}` : '',
    result: published ? rec.ebStatus || '' : '',
    ebRole: isEB ? rec.ebRole || '' : '',
    team: isEB ? rec.team || '' : '',
  };
}

/** Keeps an interview record in step when a membership's email or HQ decision changes. */
export const syncInterviewWithMembership = (appId, change = {}) => (appId ? inTurn(() => keepInStep(appId, change)) : null);

async function keepInStep(appId, { rejected = false, rejectionReason = '', restored = false }) {
  const settings = await getSettings();
  const id = `${roundKey(settings.round)}__${appId}`;
  const rec = await hget(KINDS.interview, id);
  if (!rec) return null;
  let dirty = false;
  if (rejected) {
    if (rec.ebStatus !== 'not_selected') {
      rec.ebStatus = 'not_selected';
      dirty = true;
    }
    if (!rec.status || rec.status === 'scheduled') {
      rec.status = 'skipped';
      dirty = true;
    }
    const nextNote = rejectionReason ? `HQ rejected: ${clean(rejectionReason, 200)}` : 'HQ rejected';
    if (rec.note !== nextNote) {
      rec.note = nextNote;
      dirty = true;
    }
  } else if (restored && String(rec.note || '').startsWith('HQ rejected')) {
    rec.note = '';
    if (rec.status === 'skipped') rec.status = rec.slotAt ? 'scheduled' : '';
    // Set by the rejection, not by the panel
    rec.ebStatus = '';
    dirty = true;
  } else if (restored && rec.ebStatus === 'selected') {
    // While the membership was back in process, their seat may have gone to someone else
    const others = (await loadBoard(settings)).filter((r) => r.candidateId !== rec.candidateId);
    if (seatsTaken(others) >= settings.ebSeats) {
      rec.ebStatus = '';
      dirty = true;
    }
  }
  return dirty ? saveRow(rec) : rec;
}

/** True when this email belongs to a published Executive Board member of the current round. */
export async function isExecutiveBoard(email) {
  const who = normalizeEmail(email);
  if (!who) return null;
  const settings = await getSettings();
  if (!settings.resultsPublished) return null;
  const key = roundKey(settings.round);
  const records = await hgetall(KINDS.interview);
  const match = records.find((r) => r.round === key && r.ebStatus === 'selected' && ownsRow(r, who));
  if (!match) return null;
  if (match.source === 'application' && match.candidateId) {
    const app = await hget(KINDS.membership, match.candidateId);
    if (lostMembership(app) || (await owesFee(match.candidateId))) return null;
  }
  return match;
}

export function formatSlotIST(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
