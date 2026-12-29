/**
 * Shared adapter between DHYUTHI events (`siteData.dhyuthiEvents`, the single source
 * of truth managed in Admin → DHYUTHI events) and the Fest Registrations / checkout
 * schema used by FestRegistrationsPage, EventDivisionPage, RegistrationsAdmin, and
 * POST /api/create-order.
 */

import { formatEventDate, formatEventTime } from './eventDetails.js';
import { festEventsNow, isRegistrationOpen, teamSizeText } from './events.js';

export const CUSTOM_FIELD_TYPES = [
  ['text', 'Short text'],
  ['textarea', 'Long text'],
  ['number', 'Number'],
  ['email', 'Email'],
  ['tel', 'Phone'],
  ['url', 'Link (URL)'],
  ['select', 'Dropdown'],
  ['checkbox', 'Checkbox'],
];

const ALLOWED_FIELD_TYPES = new Set(CUSTOM_FIELD_TYPES.map(([k]) => k));

export function normalizeFormConfig(evt = {}) {
  const fc = evt?.formConfig && typeof evt.formConfig === 'object' ? evt.formConfig : {};
  const minTeam = Math.max(1, Number(evt.minTeam) || 1);
  const maxTeam = Math.max(minTeam, Number(evt.maxTeam) || (minTeam > 1 ? minTeam : 4));

  return {
    showTeamName: fc.showTeamName !== false,
    requireTeamName: fc.requireTeamName !== undefined ? Boolean(fc.requireTeamName) : minTeam > 1,
    showCollege: fc.showCollege !== false,
    requireCollege: fc.requireCollege !== false,
    showTrack: fc.showTrack !== false,
    requireTrack: fc.requireTrack !== false,
    showTeammates: fc.showTeammates !== false && maxTeam > 1,
  };
}

/** `more`: types of questions besides the usual ones, for forms that can show them. */
export function normalizeCustomFields(list = [], more = []) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list
    .map((f, idx) => {
      if (!f || typeof f !== 'object') return null;
      const label = String(f.label || '').trim().slice(0, 80);
      if (!label) return null;
      const rawType = String(f.type || 'text').trim().toLowerCase();
      const type = ALLOWED_FIELD_TYPES.has(rawType) || more.includes(rawType) ? rawType : 'text';
      let id = String(f.id || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 48);
      if (!id || seen.has(id)) id = `cf_${idx + 1}_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 20)}`;
      seen.add(id);
      const rawOpts = Array.isArray(f.options)
        ? f.options
        : String(f.optionsText || f.options || '').split(',');
      const options =
        type === 'select'
          ? rawOpts.map((o) => String(o ?? '').trim().slice(0, 80)).filter(Boolean).slice(0, 30)
          : [];
      return {
        id,
        label,
        type,
        required: Boolean(f.required),
        placeholder: String(f.placeholder || '').trim().slice(0, 120),
        options,
      };
    })
    .filter(Boolean)
    .slice(0, 25);
}

/**
 * Validates and cleans submitted custom answers against an event's `customFields`.
 * Returns `{ answers, error }` so both client and server use the exact same rules.
 */
export function validateAndCleanCustomAnswers(event, rawAnswers) {
  const fields = normalizeCustomFields(event?.customFields);
  if (!fields.length) return { answers: [], error: '' };
  const map = rawAnswers && typeof rawAnswers === 'object' ? rawAnswers : {};
  const answers = [];

  for (const field of fields) {
    const raw = map[field.id];
    if (field.type === 'checkbox') {
      const checked = raw === true || raw === 'true' || raw === 'yes' || raw === 'on';
      if (field.required && !checked) {
        return { answers: [], error: `Please confirm "${field.label}".` };
      }
      answers.push({ id: field.id, label: field.label, type: field.type, value: checked ? 'Yes' : 'No' });
      continue;
    }

    const val = String(raw ?? '').trim().slice(0, field.type === 'textarea' ? 1000 : 300);
    if (field.required && !val) {
      return { answers: [], error: `Please fill in "${field.label}".` };
    }
    if (!val) continue;

    if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
      return { answers: [], error: `Please enter a valid email for "${field.label}".` };
    }
    if (field.type === 'url') {
      let ok = false;
      try {
        const u = new URL(val);
        ok = u.protocol === 'https:' || u.protocol === 'http:';
      } catch {
        ok = false;
      }
      if (!ok) {
        return { answers: [], error: `Please enter a valid https:// link for "${field.label}".` };
      }
    }
    if (field.type === 'number' && !Number.isFinite(Number(val))) {
      return { answers: [], error: `Please enter a valid number for "${field.label}".` };
    }
    if (field.type === 'select' && field.options.length > 0 && !field.options.includes(val)) {
      return { answers: [], error: `Please choose a valid option for "${field.label}".` };
    }

    answers.push({ id: field.id, label: field.label, type: field.type, value: val });
  }

  return { answers, error: '' };
}

/**
 * An admin corrects answers somebody gave: { id: value }. The others stay as they are, also those to
 * questions that are not asked any more. A question that was left open can stay open.
 */
export function correctAnswers(given = [], questions = [], changes = {}) {
  const asked = normalizeCustomFields(questions);
  let answers = [...given];
  for (const [id, value] of Object.entries(changes || {})) {
    const old = answers.find((a) => a.id === id);
    const question = asked.find((q) => q.id === id) || (old && { ...old, options: [] });
    if (!question) return { answers: given, error: 'This question is not asked any more. Refresh this page.' };
    const { answers: [next], error } = validateAndCleanCustomAnswers({ customFields: [{ ...question, required: Boolean(question.required && old) }] }, { [id]: question.type === 'checkbox' ? String(value).toLowerCase() : value });
    if (error) return { answers: given, error };
    answers = old ? answers.flatMap((a) => (a === old ? next || [] : a)) : [...answers, ...(next ? [next] : [])];
  }
  const place = (a) => asked.findIndex((q) => q.id === a.id) + 1 || asked.length + 1;
  return { answers: answers.sort((a, b) => place(a) - place(b)), error: '' };
}

export function dhyuthiToFestEvent(evt = {}) {
  const id = String(evt.id || '').trim();
  const title = String(evt.title || evt.name || '').trim();
  const minTeam = Math.max(1, Number(evt.minTeam) || 1);
  const maxTeam = Math.max(minTeam, Number(evt.maxTeam) || (minTeam > 1 ? minTeam : 4));
  const rawTracks = Array.isArray(evt.tracks) ? evt.tracks : [];
  const rawRules = Array.isArray(evt.rules) ? evt.rules : [];
  const rawImages = Array.isArray(evt.images) ? evt.images : [];

  return {
    id,
    name: title,
    title,
    tag: String(evt.tag || '').trim(),
    description: String(evt.description || '').trim(),
    date: formatEventDate(evt),
    time: formatEventTime(evt) || String(evt.time || '').trim(),
    startDate: evt.startDate || '',
    endDate: evt.endDate || '',
    eventDateText: evt.eventDateText || '',
    startTime: evt.startTime || '',
    endTime: evt.endTime || '',
    venue: String(evt.venue || '').trim(),
    teamSize: teamSizeText({ minTeam, maxTeam }),
    minTeam,
    maxTeam,
    isfFee: evt.isfFee,
    memberDefault: 'free', // what members of a plan get when nothing was chosen for it
    standardFee: Math.max(0, Number(evt.standardFee) || 0),
    planDiscounts: evt.planDiscounts && typeof evt.planDiscounts === 'object' ? evt.planDiscounts : {},
    prizePool: String(evt.prizePool || '').trim(),
    tracks: rawTracks.map((t) => String(t ?? '').trim()).filter(Boolean),
    rules: rawRules.map((r) => String(r ?? '').trim()).filter(Boolean),
    images: rawImages.map((img) => String(img ?? '').trim()).filter(Boolean),
    link: String(evt.link || '').trim(),
    linkLabel: String(evt.linkLabel || 'Register Now').trim(),
    formConfig: normalizeFormConfig({ ...evt, minTeam, maxTeam }),
    customFields: normalizeCustomFields(evt.customFields),
    registrationDeadline: evt.registrationDeadline || '',
    registrationOpen: isRegistrationOpen(evt),
    // Student-only fields (stripped from public GET /api/content)
    defaultSlot: evt.defaultSlot,
    groupLinks: Array.isArray(evt.groupLinks) ? evt.groupLinks : undefined,
    instructions: evt.instructions,
  };
}

/** Every fest event, with the date and place of the event on the Events page that is linked to it. */
export const getDhyuthiFestEvents = (siteData) => festEventsNow(siteData).map(dhyuthiToFestEvent);
