/**
 * Executive Board (EB) interviews.
 *
 * Everyone who applied for IETE-ISF membership in the current round is interviewed live over a
 * video call by the whole panel. Each team head scores them and recommends a team, and the top N
 * become the Executive Board. Only the EB may buy from the IETE Vault.
 *
 * One `interview` record per applicant per round, id `<round>__<applicationId>`, so a new round
 * starts clean and old rounds stay on record. Settings live in one key.
 * One `evaluation` record per head per applicant, id `<interviewId>__<team>__<personId>`, so heads who
 * save at the same moment never overwrite each other. It keeps a copy of the form it was filled in on,
 * because every team has its own. (Rounds from before the panel kept scores inside the interview
 * record, on the shared `criteria`; those still count where there are no evaluations.)
 */
import crypto from 'node:crypto';
import { getJSON, setJSON, hfind, hget, hgetall, hset } from './store.js';
import { KINDS, saveRecord } from './records.js';
import { httpError, clean, isEmail, makeId } from './http.js';
import { normalizeEmail } from './memberAuth.js';
import { getPublished } from './content.js';
import { TEAMS, TEAM_NAMES, headsToEvaluate, interviewPanel, marksOf, maxOf, officialForm, teamVotes, topTeam } from '../../src/utils/interviewPanel.js';

const EVALUATIONS = 'records:evaluation';

export const SETTINGS_KEY = 'interviews:settings';

export const DEFAULT_SETTINGS = {
  round: `${new Date().getFullYear()}–${String(new Date().getFullYear() + 1).slice(2)}`,
  ebSeats: 25,
  minutes: 15,
  appliedFrom: '',
  resultsPublished: false,
  // A public Jitsi server that may be shown inside other websites and needs no account
  callServer: 'kmeet.infomaniak.com',
  // What each team head scores: { technical: [{ id, label, max }], events: [...], ... }
  forms: Object.fromEntries(TEAMS.map((t) => [t.id, officialForm(t)])),
  // Only for reading scores from before every team had its own form
  criteria: [
    { id: 'technical', label: 'Technical knowledge', max: 10 },
    { id: 'communication', label: 'Communication', max: 10 },
    { id: 'commitment', label: 'Commitment & availability', max: 10 },
    { id: 'leadership', label: 'Leadership & teamwork', max: 10 },
    { id: 'ideas', label: 'Ideas for the chapter', max: 10 },
  ],
};

const STATUSES = ['scheduled', 'done', 'no_show', 'skipped'];

export function roundKey(round) {
  return String(round || 'round').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'round';
}

export async function getSettings() {
  const saved = (await getJSON(SETTINGS_KEY)) || {};
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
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
  if (input.minutes !== undefined) {
    const n = Math.floor(Number(input.minutes));
    if (!Number.isFinite(n) || n < 5 || n > 120) throw httpError(400, 'Interview length must be between 5 and 120 minutes.');
    next.minutes = n;
  }
  if (input.appliedFrom !== undefined) {
    const s = clean(input.appliedFrom, 10);
    if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw httpError(400, 'Pick a valid date.');
    next.appliedFrom = s;
  }
  if (input.callServer !== undefined) {
    const host = clean(input.callServer, 120).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '') || DEFAULT_SETTINGS.callServer;
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) throw httpError(400, 'Write the video call server like kmeet.infomaniak.com.');
    next.callServer = host;
  }
  if (input.resultsPublished !== undefined) next.resultsPublished = Boolean(input.resultsPublished);
  if (input.forms !== undefined) {
    next.forms = { ...current.forms };
    for (const team of TEAMS) if (input.forms?.[team.id] !== undefined) next.forms[team.id] = cleanForm(input.forms[team.id], team);
  }
  await setJSON(SETTINGS_KEY, next);
  return next;
}

/** Students can join from 10 minutes before their time until 30 minutes after it should have ended. */
export const JOIN_EARLY_MS = 10 * 60 * 1000;
export const JOIN_LATE_MS = 30 * 60 * 1000;

const slotEnd = (row, settings) => new Date(row.slotAt).getTime() + (row.minutes || settings.minutes) * 60 * 1000;

/** Interviewed once every team's head has scored them, or once their time is over and someone has. */
export function statusOf(row, evaluations, panel, settings) {
  if (!evaluations.length || row.status === 'done' || row.status === 'skipped') return row.status || '';
  if (row.status === 'no_show') return 'done';
  return !headsToEvaluate(panel, evaluations).length || !row.slotAt || Date.now() > slotEnd(row, settings) ? 'done' : row.status || '';
}

export async function loadPanel() {
  const { content } = await getPublished();
  return interviewPanel(content);
}

export const evaluationsOf = (interviewId) => hfind(EVALUATIONS, 'interviewId', interviewId);
export const evaluationsInRound = (settings) => hfind(EVALUATIONS, 'round', roundKey(settings.round));

/** Saves a board row without the parts that are worked out when it is read. */
function saveRow({ unsaved, evaluations, ...row }) {
  return saveRecord(row);
}

/** Hard to guess, so only the student and the panel know where the call is. */
function newRoom() {
  return `CBIT-IETE-Interview-${crypto.randomBytes(9).toString('base64url')}`;
}

export function callUrl(rec) {
  return rec?.callUrl || (rec?.room ? `/interview/${encodeURIComponent(rec.candidateId)}` : '');
}

/** Another public call with the same name, for when the one inside our page does not work. */
export const backupCallUrl = (rec) => rec?.callUrl || (rec?.room ? `https://meet.jit.si/${rec.room}` : '');

export function averageScore(rec, criteria) {
  const own = rec?.evaluations || [];
  const sheets = (own.length ? own : Object.values(rec?.scores || {})).filter((s) => s && s.marks);
  if (!sheets.length) return null;
  // Each head's marks as a share of their own form, so every team counts the same
  const share = ({ marks, form = criteria }) => (marksOf(form, marks) / (maxOf(form) || 1)) * 100;
  const avg = sheets.reduce((s, sheet) => s + share(sheet), 0) / sheets.length;
  return Math.round(avg * 10) / 10;
}

const PAID = (s) => s === 'paid' || s === 'confirmed';

function safeCustomer(c = {}) {
  return {
    name: clean(c.sscName || c.name, 100),
    rollNo: clean(c.rollNo, 30),
    email: clean(c.email, 120).toLowerCase(),
    officialEmail: clean(c.officialEmail, 120).toLowerCase(),
    phone: clean(c.phone, 20),
    year: clean(c.year, 20),
    branch: clean(c.branch, 30),
    section: clean(c.section, 20),
    wing: clean(c.wing, 80),
  };
}

/**
 * Everyone in this round: membership applicants (paid, not rejected, applied on or after the
 * round's start date) plus anyone added to the board by hand. Returns one row per person.
 */
export async function loadBoard(settings) {
  const key = roundKey(settings.round);
  const [apps, records, evaluations, panel] = await Promise.all([
    hgetall(KINDS.membership),
    hgetall(KINDS.interview),
    evaluationsInRound(settings),
    loadPanel(),
  ]);
  const mine = new Map(records.filter((r) => r.round === key).map((r) => [r.candidateId, r]));
  const from = settings.appliedFrom ? `${settings.appliedFrom}T00:00:00.000+05:30` : '';
  const fromMs = from ? new Date(from).getTime() : 0;

  const rows = [];
  for (const app of apps) {
    if (!PAID(app.status) || app.hqStatus === 'rejected') continue;
    const applied = app.appliedAt || app.paidAt || app.createdAt || '';
    const existing = mine.get(app.id);
    if (!existing && fromMs && new Date(applied).getTime() < fromMs) continue;
    rows.push(existing || {
      id: `${key}__${app.id}`,
      kind: 'interview',
      round: key,
      candidateId: app.id,
      source: 'application',
      customer: safeCustomer(app.customer),
      planName: app.planName || '',
      appliedAt: applied,
      status: '',
      scores: {},
      ebStatus: '',
      unsaved: true,
    });
    mine.delete(app.id);
  }
  // Added by hand, or applications that no longer qualify but were already interviewed
  // (never leak HQ-rejected applications back onto the active interview/EB board)
  const rejectedIds = new Set(apps.filter((a) => a.hqStatus === 'rejected').map((a) => a.id));
  for (const rec of mine.values()) {
    if (rec.source === 'application' && rejectedIds.has(rec.candidateId)) continue;
    rows.push(rec);
  }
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
      callLink: callUrl(r),
      teamVotes: teamVotes(r.evaluations),
    }))
    .map(({ unsaved, ...r }) => r);
  const ranked = scored
    .filter((r) => r.score !== null && r.status !== 'skipped')
    .sort((a, b) => b.score - a.score || String(a.slotAt || '').localeCompare(String(b.slotAt || '')));
  ranked.forEach((r, i) => {
    r.rank = i + 1;
  });
  return scored;
}

export async function getBoardRow(settings, candidateId) {
  const rows = await loadBoard(settings);
  const row = rows.find((r) => r.candidateId === String(candidateId || ''));
  if (!row) throw httpError(404, 'This applicant is not in the current interview round.');
  return row;
}

/** Gives a list of applicants back-to-back slots starting at `start`. */
export async function scheduleMany(settings, { ids, start, minutes, gap }) {
  const list = Array.isArray(ids) ? ids.map(String) : [];
  if (!list.length) throw httpError(400, 'Choose at least one applicant to schedule.');
  if (list.length > 200) throw httpError(400, 'Schedule at most 200 applicants at a time.');
  const startMs = new Date(start).getTime();
  if (!Number.isFinite(startMs)) throw httpError(400, 'Pick the date and time of the first interview.');
  const len = Math.floor(Number(minutes) || settings.minutes);
  const pause = Math.max(0, Math.floor(Number(gap) || 0));
  if (len < 5 || len > 120) throw httpError(400, 'Interview length must be between 5 and 120 minutes.');
  if (pause > 60) throw httpError(400, 'The break between interviews can be at most 60 minutes.');

  const rows = await loadBoard(settings);
  const byId = new Map(rows.map((r) => [r.candidateId, r]));
  const saved = [];
  let at = startMs;
  for (const id of list) {
    const row = byId.get(id);
    if (!row) continue;
    row.slotAt = new Date(at).toISOString();
    row.minutes = len;
    row.room = row.room || newRoom();
    if (!row.status || row.status === 'no_show') row.status = 'scheduled';
    row.notifiedAt = '';
    saved.push(await saveRow(row));
    at += (len + pause) * 60 * 1000;
  }
  return saved;
}

export async function scheduleOne(settings, { id, slotAt, minutes }) {
  const row = await getBoardRow(settings, id);
  if (!slotAt) {
    row.slotAt = '';
    if (row.status === 'scheduled') row.status = '';
    return saveRow(row);
  }
  const ms = new Date(slotAt).getTime();
  if (!Number.isFinite(ms)) throw httpError(400, 'Pick a valid date and time.');
  row.slotAt = new Date(ms).toISOString();
  row.minutes = Math.floor(Number(minutes) || row.minutes || settings.minutes);
  row.room = row.room || newRoom();
  if (!row.status || row.status === 'no_show') row.status = 'scheduled';
  row.notifiedAt = '';
  return saveRow(row);
}

export const markNotified = (row) => saveRow({ ...row, notifiedAt: new Date().toISOString() });

export async function updateRow(settings, { id, patch = {} }) {
  const row = await getBoardRow(settings, id);
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'status') {
      if (value !== '' && !STATUSES.includes(value)) throw httpError(400, 'Invalid interview status.');
      row.status = value;
    } else if (key === 'callUrl') {
      const s = clean(value, 400);
      if (s) {
        let ok = false;
        try {
          ok = new URL(s).protocol === 'https:';
        } catch {
          ok = false;
        }
        if (!ok) throw httpError(400, 'Paste a full https:// meeting link.');
      }
      row.callUrl = s;
    } else if (key === 'ebStatus') {
      if (!['', 'selected', 'not_selected'].includes(value)) throw httpError(400, 'Invalid Executive Board status.');
      row.ebStatus = value;
    } else if (key === 'ebRole') {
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
 * One head's evaluation of one applicant, on their own team's form. `person` comes from the sign-in,
 * never from the request, so nobody can score as someone else or on another team's form.
 */
export async function saveEvaluation(settings, person, { id, marks, comment, team }) {
  if (!person?.isHead) throw httpError(403, 'Only the team heads can evaluate candidates.');
  const row = await getBoardRow(settings, id);
  if (person.email && ownsRow(row, normalizeEmail(person.email))) throw httpError(403, 'You cannot evaluate yourself.');
  if (row.status === 'skipped' || (!row.slotAt && !row.status)) throw httpError(400, 'This interview is not scheduled yet.');
  const form = settings.forms[person.teamId];
  if (Object.keys(marks || {}).some((key) => !form.some((c) => c.id === key))) {
    throw httpError(400, `These marks are not on the ${person.team} form. Refresh this page and fill it in again.`);
  }
  const cleanMarks = {};
  for (const c of form) {
    const raw = marks?.[c.id];
    if (raw === '' || raw === undefined || raw === null) throw httpError(400, `Give a mark for "${c.label}".`);
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > c.max) throw httpError(400, `"${c.label}" must be between 0 and ${c.max}.`);
    cleanMarks[c.id] = n;
  }
  const bestTeam = clean(team, 60);
  if (!TEAM_NAMES.includes(bestTeam)) throw httpError(400, 'Choose the team that suits this candidate best.');
  const now = new Date().toISOString();
  const recordId = `${row.id}__${person.teamId}__${person.id}`;
  const earlier = row.evaluations.find((e) => e.id === recordId);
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
    forTeam: person.teamId,
    form,
    marks: cleanMarks,
    comment: clean(comment, 600),
    team: bestTeam,
    createdAt: earlier?.createdAt || now,
    updatedAt: now,
  };
  await hset(EVALUATIONS, recordId, evaluation);
  return evaluation;
}

/** Marks the top `seats` by average score as selected and everyone else who was scored as not selected. */
export async function selectTop(settings, seats) {
  const n = Math.floor(Number(seats) || settings.ebSeats);
  if (n < 1 || n > 200) throw httpError(400, 'Executive Board seats must be between 1 and 200.');
  const rows = await loadBoard(settings);
  const view = boardView(rows, settings);
  const ranked = view.filter((r) => r.rank).sort((a, b) => a.rank - b.rank);
  if (!ranked.length) throw httpError(400, 'Nobody has been scored yet.');
  const chosen = new Set(ranked.slice(0, n).map((r) => r.candidateId));
  const byId = new Map(rows.map((r) => [r.candidateId, r]));
  for (const r of ranked) {
    const row = byId.get(r.candidateId);
    const next = chosen.has(r.candidateId) ? 'selected' : 'not_selected';
    if (row.ebStatus !== next) {
      row.ebStatus = next;
      await saveRow(row);
    }
  }
  if (n !== settings.ebSeats) await saveSettings({ ebSeats: n });
  return { selected: chosen.size, scored: ranked.length };
}

/** Puts everyone selected who has no team yet into the team most heads recommended. */
export async function assignTeams(settings) {
  const rows = (await loadBoard(settings)).filter((r) => r.ebStatus === 'selected' && !r.team && r.evaluations.length);
  let placed = 0;
  for (const row of rows) {
    const team = topTeam(row.evaluations);
    if (!team) continue;
    await saveRow({ ...row, team });
    placed += 1;
  }
  return { placed, undecided: rows.length - placed };
}

/** Puts someone on the Executive Board who did not apply through the website (e.g. an existing office bearer). */
export async function addManualMember(settings, body = {}) {
  const customer = {
    name: clean(body.name, 100),
    rollNo: clean(body.rollNo, 30).toUpperCase(),
    email: clean(body.email, 120).toLowerCase(),
    officialEmail: '',
    phone: clean(body.phone, 20),
    year: clean(body.year, 20),
    branch: clean(body.branch, 30),
    section: '',
    wing: '',
  };
  if (!customer.name) throw httpError(400, 'Enter their name.');
  if (!isEmail(customer.email)) throw httpError(400, 'Enter the email they sign in to the website with.');
  const rows = await loadBoard(settings);
  if (rows.some((r) => [r.customer?.email, r.customer?.officialEmail].includes(customer.email))) {
    throw httpError(400, 'This email is already on the interview board. Mark them as Executive Board there.');
  }
  const key = roundKey(settings.round);
  const candidateId = makeId('EB');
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

export const ownsRow = (rec, email) =>
  [rec?.customer?.email, rec?.customer?.officialEmail].some((e) => e && normalizeEmail(e) === email);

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
  const rec = records.find((r) => r.round === key && ownsRow(r, who));
  if (!rec) return null;
  const [evaluations, panel] = await Promise.all([evaluationsOf(rec.id), loadPanel()]);
  const status = statusOf(rec, evaluations, panel, settings);
  const published = Boolean(settings.resultsPublished);
  const isEB = published && rec.ebStatus === 'selected';
  if (!rec.slotAt && !isEB && !(published && rec.ebStatus)) return null;
  return {
    round: settings.round,
    slotAt: rec.slotAt || '',
    minutes: rec.minutes || settings.minutes,
    status,
    joinUrl: rec.slotAt && status === 'scheduled' ? callUrl(rec) : '',
    result: published ? rec.ebStatus || '' : '',
    ebRole: isEB ? rec.ebRole || '' : '',
    team: isEB ? rec.team || '' : '',
  };
}

/** Keeps an interview record in step when a membership's email or HQ decision changes. */
export async function syncInterviewWithMembership(
  appId,
  { email, rejected = false, rejectionReason = '', restored = false } = {}
) {
  if (!appId) return null;
  const settings = await getSettings();
  const id = `${roundKey(settings.round)}__${appId}`;
  const rec = await hget(KINDS.interview, id);
  if (!rec) return null;
  let dirty = false;
  if (email !== undefined) {
    const nextEmail = clean(email, 120).toLowerCase();
    if (nextEmail && rec.customer?.email !== nextEmail) {
      rec.customer = { ...rec.customer, email: nextEmail };
      dirty = true;
    }
  }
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
    dirty = true;
  }
  return dirty ? saveRecord(rec) : rec;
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
    if (app?.hqStatus === 'rejected') return null;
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
