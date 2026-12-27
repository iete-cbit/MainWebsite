/** Dates, search and spreadsheets shared by Membership applications, Active members and EB recruitment. */

const IST_OFFSET_MS = 330 * 60 * 1000;

export function fmtSlot(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function fmtTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 'Mon, 4 Jan' in India */
export function fmtDay(moment) {
  return new Date(moment).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' });
}

export function fmtShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function toIstInput(iso) {
  if (!iso) return '';
  return new Date(new Date(iso).getTime() + IST_OFFSET_MS).toISOString().slice(0, 16);
}

export function fromIstInput(value) {
  return value ? new Date(`${value}:00+05:30`).toISOString() : '';
}

export function todayIst() {
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function toCsv(rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return rows.map((r) => r.map(esc).join(',')).join('\n');
}

export const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export function matchesQuery(row, q) {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const c = row.customer || {};
  return [
    row.id,
    row.ieteMemberId,
    c.name,
    c.sscName,
    c.rollNo,
    c.email,
    c.officialEmail,
    c.formEmail,
    ...(c.otherEmails || []),
    c.phone,
    c.branch,
    c.year,
    c.wing,
    row.planName,
    row.ebRole,
    row.team,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(needle);
}
