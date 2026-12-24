/**
 * Formatting & backwards-compatibility helpers for structured event records.
 * Works identically for new events (separate date/duration/time/venue/fee fields)
 * and older events saved before the upgrade (combined `date` and `format` strings).
 */
import { eventRange } from './eventSchedule.js';

function parseIsoDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return null;
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmtShortDate(iso) {
  const d = parseIsoDate(iso);
  if (!d) return '';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatTime12h(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return s;
  let hh = Number(m[1]);
  const mm = m[2];
  const suffix = hh >= 12 ? 'PM' : 'AM';
  hh = hh % 12 || 12;
  return `${hh}:${mm} ${suffix}`;
}

export function formatEventDate(evt) {
  if (!evt) return '';
  const range = evt.startDate ? eventRange(evt) : null;
  const start = fmtShortDate(range?.start);
  const end = fmtShortDate(range?.end);
  if (start && end && end !== start) return `${start} – ${end}`;
  if (start) return start;
  if (evt.eventDateText) return String(evt.eventDateText).trim();
  const legacy = String(evt.date || '').trim();
  return legacy.includes('·') ? legacy.split('·')[0].trim() : legacy;
}

export function formatEventDuration(evt) {
  if (!evt) return '';
  if (evt.duration) return String(evt.duration).trim();
  const legacy = String(evt.date || '').trim();
  if (legacy.includes('·')) return legacy.split('·').slice(1).join('·').trim();
  return '';
}

export function formatEventTime(evt) {
  if (!evt) return '';
  const s = formatTime12h(evt.startTime);
  const e = formatTime12h(evt.endTime);
  if (s && e) return `${s} – ${e}`;
  return s || e || '';
}

export function formatDeadline(evt) {
  if (!evt?.registrationDeadline) return '';
  return fmtShortDate(evt.registrationDeadline) || String(evt.registrationDeadline).trim();
}

/** Builds compact combined `date` / `format` summary strings for legacy displays. */
export function buildCompactDate(form) {
  const datePart = formatEventDate(form);
  const durPart = String(form.duration || '').trim();
  return [datePart, durPart].filter(Boolean).join(' · ');
}

export function buildCompactFormat(form) {
  return [form.capacity, form.teamSize, form.mode]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(' · ') || String(form.format || '').trim();
}

/**
 * Splits an older event (with combined `date: "18–19 Jan 2027 · 2 Days"` or
 * `format: "60 Seats · KiCad + Soldering"`) into separate admin editor fields.
 */
export function normalizeEventForEditor(evt = {}) {
  let startDate = evt.startDate || '';
  let endDate = evt.endDate || '';
  let eventDateText = evt.eventDateText || '';
  let duration = evt.duration || '';

  if (!startDate && !eventDateText && evt.date) {
    const parts = String(evt.date).split('·').map((s) => s.trim()).filter(Boolean);
    if (parts[0]) eventDateText = parts[0];
    if (!duration && parts[1]) duration = parts.slice(1).join(' · ');
  }

  let capacity = evt.capacity || '';
  let format = evt.format || '';
  if (!capacity && evt.format) {
    const parts = String(evt.format).split('·').map((s) => s.trim()).filter(Boolean);
    if (parts[0] && /seat|participant|attendee|student|team|open/i.test(parts[0])) {
      capacity = parts[0];
    }
  }

  return {
    id: evt.id || '',
    title: evt.title || '',
    status: evt.status || 'Upcoming',
    summary: evt.summary || '',
    calendarNote: evt.calendarNote || '',
    fullDescription: evt.fullDescription || '',
    startDate,
    endDate,
    eventDateText,
    duration,
    startTime: evt.startTime || '',
    endTime: evt.endTime || '',
    mode: evt.mode || 'Offline (On Campus)',
    venue: evt.venue || '',
    fee: evt.fee || '',
    standardFee:
      evt.standardFee !== undefined && evt.standardFee !== null && evt.standardFee !== ''
        ? Number(evt.standardFee)
        : '',
    isfFee:
      evt.isfFee !== undefined && evt.isfFee !== null && evt.isfFee !== ''
        ? Number(evt.isfFee)
        : '',
    planDiscounts: evt.planDiscounts && typeof evt.planDiscounts === 'object' ? evt.planDiscounts : {},
    capacity,
    teamSize: evt.teamSize || '',
    registrationDeadline: evt.registrationDeadline || '',
    eligibility: evt.eligibility || '',
    speaker: evt.speaker || '',
    certificate: evt.certificate || '',
    prerequisites: evt.prerequisites || '',
    thingsToBring: evt.thingsToBring || '',
    agendaText: Array.isArray(evt.agenda) ? evt.agenda.join('\n') : '',
    contactInfo: evt.contactInfo || '',
    format,
    festLinkedId: evt.festLinkedId || '',
    registrationOpen: evt.registrationOpen !== false,
    whatsappLink: evt.whatsappLink || '',
    groupLinks: Array.isArray(evt.groupLinks) ? evt.groupLinks : [],
    instructions: evt.instructions || '',
    images: Array.isArray(evt.images) ? evt.images : [],
  };
}

export function formatEventFeeBadge(evt) {
  if (!evt) return '';
  if (evt.fee && String(evt.fee).trim()) return String(evt.fee).trim();
  if (evt.standardFee !== undefined && evt.standardFee !== null && evt.standardFee !== '') {
    const std = Math.max(0, Number(evt.standardFee) || 0);
    return std === 0 ? 'Free' : `₹${std}`;
  }
  return '';
}

export function hasStructuredPricing(evt) {
  return (
    evt &&
    evt.standardFee !== undefined &&
    evt.standardFee !== null &&
    evt.standardFee !== '' &&
    Number(evt.standardFee) >= 0
  );
}

export function hasExtraEventDetails(evt) {
  if (!evt) return false;
  const has = (v) => Boolean(String(v ?? '').trim());
  return Boolean(
    has(evt.fullDescription) ||
      has(evt.speaker) ||
      has(evt.certificate) ||
      has(evt.prerequisites) ||
      has(evt.thingsToBring) ||
      has(evt.contactInfo) ||
      (Array.isArray(evt.agenda) && evt.agenda.some(has))
  );
}
