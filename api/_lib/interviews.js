/**
 * Executive Board (EB) interviews.
 *
 * Everyone who applied for IETE-ISF membership in the current round is interviewed live over a
 * video call, scored by the panel, and the top N become the Executive Board. Only the EB may buy
 * from the IETE Vault.
 *
 * One `interview` record per applicant per round, id `<round>__<applicationId>`, so a new round
 * starts clean and old rounds stay on record. Settings live in one key.
 */
import crypto from 'node:crypto';
import { getJSON, setJSON, hget, hgetall } from './store.js';
import { KINDS, saveRecord } from './records.js';
import { httpError, clean, isEmail, makeId } from './http.js';
import { normalizeEmail } from './memberAuth.js';

export const SETTINGS_KEY = 'interviews:settings';

export const DEFAULT_SETTINGS = {
  round: `${new Date().getFullYear()}–${String(new Date().getFullYear() + 1).slice(2)}`,
  ebSeats: 25,
  minutes: 15,
  appliedFrom: '',
  resultsPublished: false,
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
  return { ...DEFAULT_SETTINGS, ...saved, criteria: saved.criteria?.length ? saved.criteria : DEFAULT_SETTINGS.criteria };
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
  if (input.resultsPublished !== undefined) next.resultsPublished = Boolean(input.resultsPublished);
  if (input.criteria !== undefined) {
    const list = (Array.isArray(input.criteria) ? input.criteria : [])
      .map((c) => ({
        id: clean(c.id, 40).replace(/[^a-z0-9-]/gi, '') || `c${crypto.randomBytes(3).toString('hex')}`,
        label: clean(c.label, 60),
        max: Math.floor(Number(c.max)),
      }))
      .filter((c) => c.label);
    if (!list.length) throw httpError(400, 'Add at least one scoring criterion.');
    if (list.length > 12) throw httpError(400, 'Use at most 12 criteria.');
    if (list.some((c) => !Number.isFinite(c.max) || c.max < 1 || c.max > 100)) {
      throw httpError(400, 'Each criterion needs a maximum mark between 1 and 100.');
    }
    if (new Set(list.map((c) => c.id)).size !== list.length) throw httpError(400, 'Two criteria have the same id.');
    next.criteria = list;
  }
  await setJSON(SETTINGS_KEY, next);
  return next;
}

/** Hard to guess, so only the student and the panel know where the call is. */
function newRoom() {
  return `CBIT-IETE-Interview-${crypto.randomBytes(9).toString('base64url')}`;
}

export function callUrl(rec) {
  return rec?.callUrl || (rec?.room ? `https://meet.jit.si/${rec.room}` : '');
}

/** Score out of 100 from one interviewer's marks. */
function percentOf(marks, criteria) {
  const max = criteria.reduce((s, c) => s + c.max, 0) || 1;
  const got = criteria.reduce((s, c) => s + Math.min(c.max, Math.max(0, Number(marks?.[c.id]) || 0)), 0);
  return (got / max) * 100;
}

export function averageScore(rec, criteria) {
  const sheets = Object.values(rec?.scores || {}).filter((s) => s && s.marks);
  if (!sheets.length) return null;
  const avg = sheets.reduce((s, sheet) => s + percentOf(sheet.marks, criteria), 0) / sheets.length;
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
  const [apps, records] = await Promise.all([hgetall(KINDS.membership), hgetall(KINDS.interview)]);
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
  return rows;
}

/** What the admin screen needs, with the average and rank filled in. */
export function boardView(rows, settings) {
  const scored = rows
    .map((r) => ({ ...r, score: averageScore(r, settings.criteria), callLink: callUrl(r) }))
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
  delete row.unsaved;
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
    delete row.unsaved;
    row.slotAt = new Date(at).toISOString();
    row.minutes = len;
    row.room = row.room || newRoom();
    if (!row.status || row.status === 'no_show') row.status = 'scheduled';
    row.notifiedAt = '';
    saved.push(await saveRecord(row));
    at += (len + pause) * 60 * 1000;
  }
  return saved;
}

export async function scheduleOne(settings, { id, slotAt, minutes }) {
  const row = await getBoardRow(settings, id);
  if (!slotAt) {
    row.slotAt = '';
    if (row.status === 'scheduled') row.status = '';
    return saveRecord(row);
  }
  const ms = new Date(slotAt).getTime();
  if (!Number.isFinite(ms)) throw httpError(400, 'Pick a valid date and time.');
  row.slotAt = new Date(ms).toISOString();
  row.minutes = Math.floor(Number(minutes) || row.minutes || settings.minutes);
  row.room = row.room || newRoom();
  if (!row.status || row.status === 'no_show') row.status = 'scheduled';
  row.notifiedAt = '';
  return saveRecord(row);
}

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
    } else if (key === 'note') {
      row.note = clean(value, 500);
    } else {
      throw httpError(400, `Cannot change ${key}.`);
    }
  }
  return saveRecord(row);
}

export async function saveScore(settings, { id, interviewer, marks, comment }) {
  const who = clean(interviewer, 40);
  if (!who) throw httpError(400, 'Type your name as the interviewer first, so scores from different panel members are kept apart.');
  const row = await getBoardRow(settings, id);
  const clean_marks = {};
  for (const c of settings.criteria) {
    const raw = marks?.[c.id];
    if (raw === '' || raw === undefined || raw === null) throw httpError(400, `Give a mark for "${c.label}".`);
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > c.max) throw httpError(400, `"${c.label}" must be between 0 and ${c.max}.`);
    clean_marks[c.id] = n;
  }
  row.scores = { ...(row.scores || {}), [who.toLowerCase()]: { by: who, marks: clean_marks, comment: clean(comment, 600), at: new Date().toISOString() } };
  if (!row.status || row.status === 'scheduled' || row.status === 'no_show') row.status = 'done';
  return saveRecord(row);
}

export async function removeScore(settings, { id, interviewer }) {
  const row = await getBoardRow(settings, id);
  const key = clean(interviewer, 40).toLowerCase();
  if (!row.scores?.[key]) throw httpError(404, 'No score from that interviewer.');
  const { [key]: _gone, ...rest } = row.scores;
  row.scores = rest;
  return saveRecord(row);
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
    delete row.unsaved;
    const next = chosen.has(r.candidateId) ? 'selected' : 'not_selected';
    if (row.ebStatus !== next) {
      row.ebStatus = next;
      await saveRecord(row);
    }
  }
  if (n !== settings.ebSeats) await saveSettings({ ebSeats: n });
  return { selected: chosen.size, scored: ranked.length };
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

const ownsRow = (rec, email) =>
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
  const published = Boolean(settings.resultsPublished);
  const isEB = published && rec.ebStatus === 'selected';
  if (!rec.slotAt && !isEB && !(published && rec.ebStatus)) return null;
  return {
    round: settings.round,
    slotAt: rec.slotAt || '',
    minutes: rec.minutes || settings.minutes,
    status: rec.status || '',
    joinUrl: rec.slotAt && rec.status === 'scheduled' ? callUrl(rec) : '',
    result: published ? rec.ebStatus || '' : '',
    ebRole: isEB ? rec.ebRole || '' : '',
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
