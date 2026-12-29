/**
 * Formatting & backwards-compatibility helpers for structured event records.
 * Works identically for new events (separate date/duration/time/venue/fee fields)
 * and older events saved before the upgrade (combined `date` and `format` strings).
 */
import { daysBetween, eventRange } from './eventSchedule.js';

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

/**
 * How long an event is, from its dates and times: "2 Days", "24 Hours", "Full Day" or "3 Hours".
 * '' when they do not say, such as when only the first day is known.
 */
export function durationFrom(evt) {
  const range = evt?.startDate ? eventRange(evt) : null;
  if (!range) return '';
  const days = daysBetween(range.start, range.end) + 1;
  const minutesOf = (time) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(time || ''));
    return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  };
  const from = minutesOf(evt.startTime);
  const to = minutesOf(evt.endTime);
  // Through the night, such as from 6 PM to 10 AM
  const overnight = days === 2 && !evt.endDate && to <= from;
  if (days > 1 && !overnight) return `${days} Days`;
  const long = to - from + (overnight ? 24 * 60 : 0);
  if (!(long > 0)) return '';
  if (!overnight && long >= 6 * 60) return 'Full Day';
  const hours = Math.floor(long / 60);
  const rest = long % 60;
  return [hours && `${hours} ${hours === 1 ? 'Hour' : 'Hours'}`, rest && `${rest} Min`].filter(Boolean).join(' ');
}

/** What was typed only counts when the dates and times do not say it. */
export function formatEventDuration(evt) {
  if (!evt) return '';
  const known = durationFrom(evt);
  if (known) return known;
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
  // "2 Days" without a last day: the last day says the same
  const range = startDate && !endDate ? eventRange({ startDate, duration }) : null;
  if (range && range.end > range.start) endDate = range.end;

  let capacity = evt.capacity || '';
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
    festLinkedId: evt.festLinkedId || '',
    registrationOpen: evt.registrationOpen !== false,
    groupLinks: Array.isArray(evt.groupLinks) ? evt.groupLinks : [],
    instructions: evt.instructions || '',
    images: Array.isArray(evt.images) ? evt.images : [],
  };
}

export function formatEventFeeBadge(evt) {
  if (!evt) return '';
  if (hasStructuredPricing(evt)) return Number(evt.standardFee) === 0 ? 'Free' : `₹${Number(evt.standardFee)}`;
  // Older events had a text such as "Free" only
  return String(evt.fee || '').trim();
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
