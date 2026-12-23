import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  IdCard,
  Mail,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Star,
  Trash2,
  Trophy,
  Undo2,
  Upload,
  UserMinus,
  UserPlus,
  UserX,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../utils/api';
import { downloadTextFile } from '../../utils/cmsExport';
import { useSiteData } from '../../context/SiteDataContext';
import { CBIT_BRANCHES } from '../../data/siteData';
import { Actions, Badge, Button, Field, FileButton, FormActions, PageHeader, SearchBar, Tabs } from './AdminUI';
import { isPaid, useRecords } from './AdminRecords';

/* ---------------------------------------------------------------- helpers */

const IST_OFFSET_MS = 330 * 60 * 1000;

function fmtSlot(iso) {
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

function fmtTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function toIstInput(iso) {
  if (!iso) return '';
  return new Date(new Date(iso).getTime() + IST_OFFSET_MS).toISOString().slice(0, 16);
}

function fromIstInput(value) {
  return value ? new Date(`${value}:00+05:30`).toISOString() : '';
}

function todayIst() {
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function withName(link, name) {
  if (!link) return '';
  try {
    const u = new URL(link);
    if (u.hostname === 'meet.jit.si' && !u.hash) {
      u.hash = `userInfo.displayName=${encodeURIComponent(JSON.stringify(name))}&config.prejoinConfig.enabled=true`;
    }
    return u.toString();
  } catch {
    return link;
  }
}

function toCsv(rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return rows.map((r) => r.map(esc).join(',')).join('\n');
}

const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const IV_STATUS = {
  scheduled: { tone: 'info', icon: CalendarClock, label: 'Scheduled' },
  done: { tone: 'ok', icon: Check, label: 'Interviewed' },
  no_show: { tone: 'bad', icon: UserX, label: 'Did not join' },
  skipped: { icon: X, label: 'Skipped' },
};

const MEMBER_CSV_TEMPLATE = [
  'name,rollNo,email,phone,branch,year,wing,planName,ieteMemberId,acceptedAt,expiresAt',
  'Sai Charan,160123735042,sai@cbit.ac.in,9876543210,ECE,3rd Year,VLSI & Semiconductor Wing,IETE-ISF Full Tenure Membership,ISF-2026-001,2026-02-15,2028-02-15',
  'Ananya Rao,160124735018,ananya@cbit.ac.in,9123456780,ECE,2nd Year,IoT & Robotics Wing,IETE-ISF Annual Student Membership,ISF-2026-002,2026-08-01,2027-08-01',
].join('\n');

const HEADER_ALIASES = {
  name: ['name', 'fullname', 'studentname', 'membername'],
  rollNo: ['rollno', 'rollnumber', 'roll', 'htno', 'hallticket', 'idnumber'],
  email: ['email', 'emailid', 'emailaddress', 'mail'],
  phone: ['phone', 'mobile', 'mobilenumber', 'phonenumber', 'contact', 'whatsapp'],
  branch: ['branch', 'dept', 'department'],
  year: ['year', 'studyyear', 'academic_year', 'sem'],
  wing: ['wing', 'primarywing', 'domain'],
  planName: ['plan', 'planname', 'membershipplan', 'tier'],
  ieteMemberId: ['ietememberid', 'ietehqid', 'hqid', 'memberid', 'isfid', 'membershipid'],
  acceptedAt: ['acceptedat', 'accepteddate', 'activatedat', 'activationdate', 'joineddate', 'startdate', 'date'],
  expiresAt: ['expiresat', 'expirydate', 'validuntil', 'validtill', 'enddate', 'expiry'],
  amount: ['amount', 'fee', 'paid'],
};

function parseDelimitedLine(line, delimiter) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function mapHeaderKey(raw) {
  const key = String(raw || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.includes(key)) return field;
  }
  return null;
}

function parseMemberSheet(rawText) {
  const cleanText = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!cleanText) return { rows: [], validCount: 0, invalidCount: 0 };
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (!lines.length) return { rows: [], validCount: 0, invalidCount: 0 };

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const firstCols = parseDelimitedLine(lines[0], delimiter);
  const mappedHeaders = firstCols.map(mapHeaderKey);
  const hasHeader = mappedHeaders.some((h) => h === 'name' || h === 'rollNo');

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const fallbackOrder = ['name', 'rollNo', 'email', 'phone', 'branch', 'year', 'ieteMemberId', 'acceptedAt', 'expiresAt'];
  const colMap = hasHeader ? mappedHeaders : fallbackOrder;

  const rows = dataLines.map((line, idx) => {
    const cols = parseDelimitedLine(line, delimiter);
    const obj = { _rowNum: idx + (hasHeader ? 2 : 1) };
    colMap.forEach((field, ci) => {
      if (field && cols[ci] !== undefined && cols[ci] !== '') obj[field] = cols[ci];
    });
    obj._valid = Boolean(obj.name && obj.rollNo);
    return obj;
  });

  const validCount = rows.filter((r) => r._valid).length;
  return { rows, validCount, invalidCount: rows.length - validCount };
}

function matchesQuery(row, q) {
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
    c.phone,
    c.branch,
    c.year,
    c.wing,
    row.planName,
    row.ebRole,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(needle);
}

/* ---------------------------------------------------------------- badges */

function PaymentBadge({ rec }) {
  if (!rec) return null;
  if (rec.paymentMode === 'simulator') {
    return (
      <>
        <Badge tone="ok" icon={CheckCircle2}>Paid</Badge>
        <Badge tone="info" icon={FlaskConical}>Test</Badge>
      </>
    );
  }
  if (rec.status === 'paid' || rec.status === 'confirmed') {
    return <Badge tone="ok" icon={CheckCircle2}>{rec.amount === 0 ? 'Confirmed' : 'Paid'}</Badge>;
  }
  if (rec.status === 'pending') return <Badge tone="wait" icon={Clock}>Payment pending</Badge>;
  if (rec.status === 'cancelled') return <Badge tone="bad" icon={XCircle}>Cancelled</Badge>;
  return null;
}

/* ---------------------------------------------------------------- inline editors */

function RoundSettings({ settings, runIv, busy, onClose }) {
  const [form, setForm] = useState(() => ({
    ...settings,
    criteria: settings.criteria.map((c) => ({ ...c })),
  }));
  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });
  const setCrit = (i, patch) =>
    setForm({ ...form, criteria: form.criteria.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const total = form.criteria.reduce((s, c) => s + (Number(c.max) || 0), 0);
  const newRound = form.round.trim() !== settings.round;

  const save = async (e) => {
    e.preventDefault();
    const out = await runIv(
      'settings',
      'settings',
      {
        settings: {
          round: form.round,
          appliedFrom: form.appliedFrom,
          minutes: form.minutes,
          ebSeats: form.ebSeats,
          criteria: form.criteria.map((c) => ({ ...c, max: Number(c.max) })),
        },
      },
      newRound ? 'New round started. Earlier rounds stay saved.' : 'Round settings saved.'
    );
    if (out) onClose();
  };

  return (
    <form className="adm-card" onSubmit={save}>
      <div className="adm-card-head">
        <h3>Interview &amp; EB round settings</h3>
        <Button size="icon" icon={X} onClick={onClose} aria-label="Close" title="Close" />
      </div>
      <div className="adm-fields">
        <Field label="Round name" required {...set('round')} />
        <Field label="Include applications made on or after" type="date" {...set('appliedFrom')} />
        <Field label="Minutes per interview" type="number" min="5" max="120" {...set('minutes')} />
        <Field label="Executive Board seats" type="number" min="1" max="200" {...set('ebSeats')} />
        {newRound && (
          <p className="adm-warn adm-wide">
            A new round name starts a fresh interview &amp; EB board: nobody is scheduled or scored,
            and last round&apos;s Executive Board can no longer buy from the Vault. HQ members stay safe.
          </p>
        )}
        <div className="adm-section-title adm-wide">Scoring sheet (total {total} marks)</div>
        <div className="adm-wide adm-iv-criteria">
          {form.criteria.map((c, i) => (
            <div key={c.id || i} className="adm-iv-crit">
              <input
                className="adm-input"
                value={c.label}
                onChange={(e) => setCrit(i, { label: e.target.value })}
                aria-label={`Criterion ${i + 1}`}
                placeholder="e.g. Technical knowledge"
              />
              <input
                className="adm-input"
                type="number"
                min="1"
                max="100"
                value={c.max}
                onChange={(e) => setCrit(i, { max: e.target.value })}
                aria-label={`Out of (criterion ${i + 1})`}
                title="Out of"
              />
              <Button
                size="icon"
                variant="danger"
                icon={Trash2}
                aria-label={`Remove ${c.label || 'criterion'}`}
                title="Remove"
                disabled={form.criteria.length <= 1}
                onClick={() => setForm({ ...form, criteria: form.criteria.filter((_, j) => j !== i) })}
              />
            </div>
          ))}
          <div>
            <Button
              size="sm"
              icon={Plus}
              disabled={form.criteria.length >= 12}
              onClick={() => setForm({ ...form, criteria: [...form.criteria, { id: '', label: '', max: 10 }] })}
            >
              Add criterion
            </Button>
          </div>
        </div>
      </div>
      <FormActions onCancel={onClose}>
        <Button type="submit" variant="primary" disabled={busy === 'settings'}>Save settings</Button>
      </FormActions>
    </form>
  );
}

function ScoreSheet({ ivRow, settings, interviewer, setInterviewer, runIv, busy }) {
  const mineKey = interviewer.trim().toLowerCase();
  const mine = ivRow.scores?.[mineKey];
  const [marks, setMarks] = useState(() => ({ ...(mine?.marks || {}) }));
  const [comment, setComment] = useState(mine?.comment || '');
  useEffect(() => {
    setMarks({ ...(mine?.marks || {}) });
    setComment(mine?.comment || '');
  }, [mineKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const max = settings.criteria.reduce((s, c) => s + c.max, 0);
  const got = settings.criteria.reduce((s, c) => s + (Number(marks[c.id]) || 0), 0);
  const others = Object.entries(ivRow.scores || {}).filter(([k]) => k !== mineKey);

  const save = (e) => {
    e.preventDefault();
    runIv(
      ivRow.candidateId,
      'score',
      { id: ivRow.candidateId, interviewer, marks, comment },
      `Score saved for ${ivRow.customer?.name}.`
    );
  };

  return (
    <form onSubmit={save} className="adm-iv-sheet">
      <div className="adm-fields">
        <Field
          label="Your name (interviewer)"
          required
          value={interviewer}
          onChange={setInterviewer}
          placeholder="e.g. Priya (Chairperson)"
        />
        <div className="adm-iv-total" aria-live="polite">
          <span className="adm-label">Your total</span>
          <strong>{got} / {max}</strong>
          <span className="adm-muted">{max ? Math.round((got / max) * 100) : 0} out of 100</span>
        </div>
        {settings.criteria.map((c) => (
          <Field
            key={c.id}
            label={`${c.label} (out of ${c.max})`}
            type="number"
            min="0"
            max={c.max}
            step="0.5"
            required
            inputMode="decimal"
            value={marks[c.id] ?? ''}
            onChange={(v) => setMarks({ ...marks, [c.id]: v })}
          />
        ))}
        <Field label="Comments (panel only)" wide rows={2} value={comment} onChange={setComment} />
      </div>
      <FormActions>
        <Button type="submit" variant="primary" icon={Star} disabled={busy === ivRow.candidateId}>
          {mine ? 'Update my score' : 'Save my score'}
        </Button>
      </FormActions>
      {others.length > 0 && (
        <div className="adm-iv-others">
          <div className="adm-label">Other panel members</div>
          {others.map(([key, sheet]) => {
            const total = settings.criteria.reduce((s, c) => s + (Number(sheet.marks?.[c.id]) || 0), 0);
            return (
              <div key={key} className="adm-iv-other">
                <div>
                  <strong>{sheet.by}</strong>: {total} / {max}
                  {sheet.comment && <div className="adm-muted">{sheet.comment}</div>}
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  icon={Trash2}
                  disabled={busy === ivRow.candidateId}
                  onClick={() =>
                    window.confirm(`Remove ${sheet.by}'s score for ${ivRow.customer?.name}?`) &&
                    runIv(ivRow.candidateId, 'remove-score', { id: ivRow.candidateId, interviewer: key }, 'Score removed.')
                  }
                >
                  Remove
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </form>
  );
}

function SlotEditor({ ivRow, settings, runIv, busy, onDone }) {
  const [when, setWhen] = useState(toIstInput(ivRow.slotAt));
  const [minutes, setMinutes] = useState(ivRow.minutes || settings.minutes);
  const [link, setLink] = useState(ivRow.callUrl || '');

  const save = async (e) => {
    e.preventDefault();
    const out = await runIv(
      ivRow.candidateId,
      'schedule',
      { id: ivRow.candidateId, slotAt: fromIstInput(when), minutes },
      'Interview time saved.'
    );
    if (out && link !== (ivRow.callUrl || '')) {
      await runIv(ivRow.candidateId, 'update', { id: ivRow.candidateId, patch: { callUrl: link } }, 'Meeting link saved.');
    }
    if (out) onDone();
  };

  return (
    <form onSubmit={save} className="adm-iv-sheet">
      <div className="adm-fields">
        <Field label="Date and time (India time)" type="datetime-local" required value={when} onChange={setWhen} />
        <Field label="Minutes" type="number" min="5" max="120" value={minutes} onChange={setMinutes} />
        <Field
          label="Custom meeting link (optional)"
          wide
          type="url"
          placeholder="Leave empty to use Jitsi Meet, or paste a Google Meet / Zoom link."
          value={link}
          onChange={setLink}
        />
      </div>
      <FormActions onCancel={onDone}>
        {ivRow.slotAt && (
          <Button
            variant="danger"
            disabled={busy === ivRow.candidateId}
            onClick={async () => {
              const out = await runIv(ivRow.candidateId, 'schedule', { id: ivRow.candidateId, slotAt: '' }, 'Time removed.');
              if (out) onDone();
            }}
          >
            Remove time
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={busy === ivRow.candidateId}>Save time</Button>
      </FormActions>
    </form>
  );
}

function RoleEditor({ ivRow, runIv, busy, onDone }) {
  const [role, setRole] = useState(ivRow.ebRole || '');
  const save = async (e) => {
    e.preventDefault();
    const out = await runIv(ivRow.candidateId, 'update', { id: ivRow.candidateId, patch: { ebRole: role } }, 'EB post saved.');
    if (out) onDone();
  };
  return (
    <form onSubmit={save} className="adm-iv-sheet">
      <div className="adm-fields">
        <Field
          label="Post on the Executive Board (printed on their Vault ID card)"
          wide
          value={role}
          onChange={setRole}
          placeholder="e.g. Technical Head, Treasurer, Design Lead"
        />
      </div>
      <FormActions onCancel={onDone}>
        <Button type="submit" variant="primary" disabled={busy === ivRow.candidateId}>Save post</Button>
      </FormActions>
    </form>
  );
}

function HqIdEditor({ row, busy, onSave, onDone }) {
  const [hqId, setHqId] = useState(row.ieteMemberId || '');
  const save = async (e) => {
    e.preventDefault();
    const ok = await onSave(hqId.trim());
    if (ok) onDone();
  };
  return (
    <form onSubmit={save} className="adm-iv-sheet">
      <Field
        label="IETE HQ Member ID"
        value={hqId}
        onChange={setHqId}
        placeholder="e.g. ISF-2026-104"
      />
      <FormActions onCancel={onDone}>
        <Button type="submit" variant="primary" disabled={busy}>Save HQ ID</Button>
      </FormActions>
    </form>
  );
}

/* ---------------------------------------------------------------- top action cards */

function BulkScheduler({ settings, picked, setPicked, waiting, runIv, busy }) {
  const [form, setForm] = useState({ date: todayIst(), time: '10:00', minutes: settings.minutes, gap: 5 });
  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });
  const ids = waiting.filter((r) => picked.has(r.id)).map((r) => r.iv?.candidateId || r.id);
  const count = ids.length;
  const start = form.date && form.time ? new Date(`${form.date}T${form.time}:00+05:30`) : null;
  const end =
    start && count
      ? new Date(start.getTime() + (count * Number(form.minutes || 0) + (count - 1) * Number(form.gap || 0)) * 60000)
      : null;

  const schedule = async () => {
    const out = await runIv(
      'bulk-iv',
      'schedule',
      { ids, start: start?.toISOString(), minutes: form.minutes, gap: form.gap },
      `${count} interview${count === 1 ? '' : 's'} scheduled.`
    );
    if (out) setPicked(new Set());
  };

  return (
    <div className="adm-card">
      <div className="adm-card-head">
        <h3>Schedule interviews back-to-back</h3>
      </div>
      <div className="adm-fields adm-fields--4">
        <Field label="Date" type="date" required {...set('date')} />
        <Field label="First slot (IST)" type="time" required {...set('time')} />
        <Field label="Minutes each" type="number" min="5" max="120" {...set('minutes')} />
        <Field label="Break (min)" type="number" min="0" max="60" {...set('gap')} />
      </div>
      <div className="adm-iv-bulk">
        <label className="adm-check">
          <input
            type="checkbox"
            checked={waiting.length > 0 && count === waiting.length}
            onChange={(e) => setPicked(new Set(e.target.checked ? waiting.map((r) => r.id) : []))}
          />
          Select all {waiting.length}
        </label>
        <span className="adm-muted">
          {count
            ? `${count} selected${end ? ` · finishes ~${fmtTime(end.toISOString())}` : ''}`
            : 'Tick applicants below'}
        </span>
        <Button variant="primary" icon={CalendarClock} disabled={!count || !start || busy === 'bulk-iv'} onClick={schedule}>
          Schedule {count || ''}
        </Button>
      </div>
    </div>
  );
}

function BulkHqBar({ eligible, picked, setPicked, emailAvailable, busy, onBulkAccept, onBulkCard }) {
  const [openAccept, setOpenAccept] = useState(false);
  const [acceptedAt, setAcceptedAt] = useState(todayIst());
  const [expiresAt, setExpiresAt] = useState('');
  const [sendEmails, setSendEmails] = useState(Boolean(emailAvailable));
  const ids = eligible.filter((r) => picked.has(r.id)).map((r) => r.id);
  const awaitIds = ids.filter((id) => {
    const row = eligible.find((r) => r.id === id);
    return row && row.hqStatus !== 'accepted';
  });

  const confirm = async () => {
    const ok = await onBulkAccept({ ids: awaitIds, acceptedAt, expiresAt, sendEmails });
    if (ok) {
      setOpenAccept(false);
      setPicked(new Set());
    }
  };

  return (
    <div className="adm-card adm-hub-bulk">
      <div className="adm-iv-bulk">
        <label className="adm-check">
          <input
            type="checkbox"
            checked={eligible.length > 0 && ids.length === eligible.length}
            onChange={(e) => setPicked(new Set(e.target.checked ? eligible.map((r) => r.id) : []))}
          />
          Select all {eligible.length}
        </label>
        <span className="adm-muted">
          {ids.length ? `${ids.length} selected` : 'Tick rows for bulk HQ approval or card tracking'}
        </span>
        <div className="adm-hub-bulk-btns">
          <Button
            size="sm"
            variant="success"
            icon={Check}
            disabled={!awaitIds.length || busy}
            onClick={() => setOpenAccept((v) => !v)}
          >
            Accept ({awaitIds.length})
          </Button>
          <Button
            size="sm"
            icon={IdCard}
            disabled={!ids.length || busy}
            onClick={() => onBulkCard(ids, true)}
          >
            Mark card issued ({ids.length})
          </Button>
          <Button
            size="sm"
            icon={Undo2}
            disabled={!ids.length || busy}
            onClick={() => onBulkCard(ids, false)}
          >
            Card pending
          </Button>
        </div>
      </div>

      {openAccept && awaitIds.length > 0 && (
        <div className="adm-panel adm-panel--ok">
          <h3>Accept {awaitIds.length} application{awaitIds.length === 1 ? '' : 's'} as HQ Approved</h3>
          <div className="adm-fields">
            <Field label="Accepted on" type="date" value={acceptedAt} onChange={setAcceptedAt} />
            <Field label="Expires on (blank = auto from plan)" type="date" value={expiresAt} onChange={setExpiresAt} />
          </div>
          {emailAvailable && (
            <label className="adm-check">
              <input type="checkbox" checked={sendEmails} onChange={(e) => setSendEmails(e.target.checked)} />
              Email acceptance confirmation to students
            </label>
          )}
          <FormActions onCancel={() => setOpenAccept(false)}>
            <Button variant="success" icon={Check} disabled={busy} onClick={confirm}>
              Confirm accept {awaitIds.length}
            </Button>
          </FormActions>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- main hub */

const STAGE_TABS = [
  { id: 'all', label: 'All' },
  { id: 'to_schedule', label: 'To schedule' },
  { id: 'interviews', label: 'Interviews' },
  { id: 'eb', label: 'Ranking & EB' },
  { id: 'hq', label: 'HQ & Cards' },
  { id: 'active', label: 'Active members' },
];

export function MembersHubAdmin({ showToast }) {
  const { siteData, updateSection } = useSiteData();
  const appStore = useRecords('membership');
  const activeStore = useRecords('active_member');

  const [board, setBoard] = useState(null);
  const [boardLoading, setBoardLoading] = useState(true);
  const [boardError, setBoardError] = useState('');
  const [busyKey, setBusyKey] = useState('');

  const [tab, setTab] = useState('all');
  const [ivSub, setIvSub] = useState('all'); // all | scheduled | done | no_show | skipped
  const [ebSub, setEbSub] = useState('ranking'); // ranking | selected
  const [hqSub, setHqSub] = useState('applied'); // applied | accepted | rejected | pending | cancelled
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const [panel, setPanel] = useState({ id: '', kind: '' });
  const [topCard, setTopCard] = useState(''); // '' | 'settings' | 'import' | 'add-member' | 'add-eb'

  // Drafts for expandable inline panels
  const [acceptDraft, setAcceptDraft] = useState({ acceptedAt: '', expiresAt: '', ieteMemberId: '' });
  const [rejectReason, setRejectReason] = useState('');
  const [certDraft, setCertDraft] = useState({ certificateTitle: '', certificateUrl: '' });
  const [revealAadharId, setRevealAadharId] = useState('');
  const [seatsDraft, setSeatsDraft] = useState(25);

  // Add member (offline) form
  const [memberForm, setMemberForm] = useState({
    name: '',
    rollNo: '',
    email: '',
    phone: '',
    branch: 'ECE',
    year: '',
    planId: '',
    amount: '',
    hqStatus: 'applied',
    ieteMemberId: '',
    acceptedAt: '',
    note: '',
  });
  // Add EB member by hand form
  const [ebForm, setEbForm] = useState({ name: '', rollNo: '', email: '', ebRole: '' });
  // CSV import
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);

  const [interviewer, setInterviewerState] = useState(() => {
    try {
      return localStorage.getItem('cbit_iete_interviewer') || '';
    } catch {
      return '';
    }
  });
  const setInterviewer = (v) => {
    setInterviewerState(v);
    try {
      localStorage.setItem('cbit_iete_interviewer', v);
    } catch {
      // ignore storage errors
    }
  };

  const loadBoard = useCallback(async () => {
    setBoardLoading(true);
    try {
      const data = await api('/api/admin?action=interviews');
      setBoard(data);
      setSeatsDraft(data.settings?.ebSeats || 25);
      setBoardError('');
    } catch (err) {
      setBoardError(err.message);
    } finally {
      setBoardLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  const reloadAll = useCallback(() => {
    appStore.reload();
    activeStore.reload();
    loadBoard();
  }, [appStore, activeStore, loadBoard]);

  const runIv = async (key, job, body, okMsg) => {
    setBusyKey(key);
    try {
      const data = await api(`/api/admin?action=interview-${job}`, { method: 'POST', body });
      setBoard({ settings: data.settings, candidates: data.candidates, email: data.email });
      if (data.settings?.ebSeats) setSeatsDraft(data.settings.ebSeats);
      if (okMsg) showToast(typeof okMsg === 'function' ? okMsg(data) : okMsg);
      return data;
    } catch (err) {
      showToast(err.message, 'error');
      return null;
    } finally {
      setBusyKey('');
    }
  };

  const runAction = async (key, fn, okMsg) => {
    setBusyKey(key);
    try {
      const out = await fn();
      if (okMsg) showToast(typeof okMsg === 'function' ? okMsg(out) : okMsg);
      return out ?? true;
    } catch (err) {
      showToast(err.message, 'error');
      return null;
    } finally {
      setBusyKey('');
    }
  };

  const applicationsOpen = siteData.aboutConfig?.membershipOpen !== false;
  const toggleApplications = () => {
    const next = !applicationsOpen;
    updateSection('aboutConfig', (prev) => ({
      ...prev,
      membershipOpen: next,
    }));
    showToast(
      next
        ? 'Membership applications are now open on /membership.'
        : 'Membership applications have been stopped.'
    );
  };

  /* ---------------- Unified data model: 1 row = 1 student across both tracks */
  const unifiedRows = useMemo(() => {
    const map = new Map();
    const apps = appStore.records || [];
    const actives = activeStore.records || [];
    const ivs = board?.candidates || [];

    for (const app of apps) {
      const id = app.id;
      const paid = isPaid(app);
      map.set(id, {
        id,
        app,
        active: null,
        iv: null,
        isManualEb: false,
        customer: app.customer || {},
        planName: app.planName || '',
        amount: Number(app.amount || 0),
        isPaidApp: paid,
        hqStatus: paid ? app.hqStatus || 'applied' : app.status,
        isActive: false,
        cardIssued: Boolean(app.cardIssued),
        ieteMemberId: app.ieteMemberId || '',
        appliedAt: app.appliedAt || app.paidAt || app.createdAt || '',
        acceptedAt: app.acceptedAt || '',
        expiresAt: app.expiresAt || '',
      });
    }

    for (const actRec of actives) {
      const id = actRec.applicationId || actRec.id;
      const existing = map.get(id);
      if (existing) {
        existing.active = actRec;
        existing.isActive = true;
        existing.hqStatus = 'accepted';
        existing.cardIssued = Boolean(actRec.cardIssued ?? existing.cardIssued);
        existing.ieteMemberId = actRec.ieteMemberId || existing.ieteMemberId;
        existing.acceptedAt = actRec.acceptedAt || actRec.activatedAt || existing.acceptedAt;
        existing.expiresAt = actRec.expiresAt || existing.expiresAt;
        existing.customer = { ...actRec.customer, ...existing.customer };
      } else {
        map.set(id, {
          id,
          app: null,
          active: actRec,
          iv: null,
          isManualEb: false,
          customer: actRec.customer || {},
          planName: actRec.planName || '',
          amount: Number(actRec.amount || 0),
          isPaidApp: true,
          hqStatus: 'accepted',
          isActive: true,
          cardIssued: Boolean(actRec.cardIssued),
          ieteMemberId: actRec.ieteMemberId || '',
          appliedAt: actRec.appliedAt || actRec.activatedAt || actRec.createdAt || '',
          acceptedAt: actRec.acceptedAt || actRec.activatedAt || '',
          expiresAt: actRec.expiresAt || '',
        });
      }
    }

    for (const iv of ivs) {
      const id = iv.candidateId;
      const existing = map.get(id);
      if (existing) {
        existing.iv = iv;
      } else {
        map.set(id, {
          id,
          app: null,
          active: null,
          iv,
          isManualEb: iv.source === 'manual',
          customer: iv.customer || {},
          planName: iv.planName || (iv.source === 'manual' ? 'Manual EB' : ''),
          amount: 0,
          isPaidApp: false,
          hqStatus: iv.source === 'manual' ? 'manual' : 'applied',
          isActive: false,
          cardIssued: false,
          ieteMemberId: '',
          appliedAt: iv.appliedAt || iv.createdAt || '',
          acceptedAt: '',
          expiresAt: '',
        });
      }
    }

    return Array.from(map.values()).map((r) => ({
      ...r,
      ivStatus: r.iv?.status || '',
      score: r.iv?.score ?? null,
      rank: r.iv?.rank ?? null,
      slotAt: r.iv?.slotAt || '',
      ebStatus: r.iv?.ebStatus || '',
      isEb: r.iv?.ebStatus === 'selected',
      ebRole: r.iv?.ebRole || '',
      inRound: Boolean(r.iv),
    }));
  }, [appStore.records, activeStore.records, board]);

  const settings = board?.settings;
  const ebSeats = settings?.ebSeats || 25;
  const published = Boolean(settings?.resultsPublished);
  const emailAvailable = Boolean(board?.email);
  const parsedImport = useMemo(() => parseMemberSheet(importText), [importText]);

  /* ---------------- Tab & sub-filter slicing */
  const allRoster = useMemo(
    () => unifiedRows.filter((r) => r.isPaidApp || r.isActive || r.isManualEb),
    [unifiedRows]
  );
  const toScheduleRows = useMemo(
    () => unifiedRows.filter((r) => r.inRound && !r.isManualEb && !r.iv?.slotAt && !r.ivStatus),
    [unifiedRows]
  );
  const interviewRows = useMemo(
    () => unifiedRows.filter((r) => r.inRound && !r.isManualEb && (r.iv?.slotAt || r.ivStatus)),
    [unifiedRows]
  );
  const rankedRows = useMemo(
    () => unifiedRows.filter((r) => r.inRound && r.rank).sort((a, b) => a.rank - b.rank),
    [unifiedRows]
  );
  const ebSelectedRows = useMemo(
    () => unifiedRows.filter((r) => r.inRound && r.isEb),
    [unifiedRows]
  );
  const awaitingHqRows = useMemo(
    () => unifiedRows.filter((r) => r.isPaidApp && r.hqStatus === 'applied'),
    [unifiedRows]
  );
  const activeMemberRows = useMemo(
    () => unifiedRows.filter((r) => r.isActive),
    [unifiedRows]
  );

  const stageTabs = STAGE_TABS.map((t) => {
    if (t.id === 'all') return { ...t, count: allRoster.length };
    if (t.id === 'to_schedule') return { ...t, count: toScheduleRows.length };
    if (t.id === 'interviews') return { ...t, count: interviewRows.length };
    if (t.id === 'eb') return { ...t, count: ebSelectedRows.length };
    if (t.id === 'hq') return { ...t, count: awaitingHqRows.length };
    if (t.id === 'active') return { ...t, count: activeMemberRows.length };
    return t;
  });

  const baseList = useMemo(() => {
    if (tab === 'all') return allRoster;
    if (tab === 'to_schedule') return toScheduleRows;
    if (tab === 'interviews') {
      if (ivSub === 'all') return interviewRows;
      return interviewRows.filter((r) => r.ivStatus === ivSub);
    }
    if (tab === 'eb') return ebSub === 'ranking' ? rankedRows : ebSelectedRows;
    if (tab === 'hq') {
      return unifiedRows.filter((r) => {
        if (r.isManualEb && !r.app && !r.active) return false;
        if (hqSub === 'applied') return r.isPaidApp && r.hqStatus === 'applied';
        if (hqSub === 'accepted') return r.hqStatus === 'accepted';
        if (hqSub === 'rejected') return r.hqStatus === 'rejected';
        if (hqSub === 'pending') return r.app?.status === 'pending';
        if (hqSub === 'cancelled') return r.app?.status === 'cancelled';
        return true;
      });
    }
    if (tab === 'active') return activeMemberRows;
    return allRoster;
  }, [tab, ivSub, ebSub, hqSub, allRoster, toScheduleRows, interviewRows, rankedRows, ebSelectedRows, activeMemberRows, unifiedRows]);

  const visible = useMemo(() => {
    const filtered = baseList.filter((r) => matchesQuery(r, search));
    if (tab === 'eb' && ebSub === 'ranking') {
      return [...filtered].sort((a, b) => a.rank - b.rank);
    }
    if (tab === 'interviews' || tab === 'to_schedule') {
      return [...filtered].sort((a, b) => String(a.slotAt || '9').localeCompare(String(b.slotAt || '9')));
    }
    return [...filtered].sort((a, b) => String(b.appliedAt || b.acceptedAt).localeCompare(String(a.appliedAt || a.acceptedAt)));
  }, [baseList, search, tab, ebSub]);

  const hqSubCounts = useMemo(() => {
    const appsOnly = unifiedRows.filter((r) => !(r.isManualEb && !r.app && !r.active));
    return [
      { id: 'applied', label: 'Awaiting HQ', count: appsOnly.filter((r) => r.isPaidApp && r.hqStatus === 'applied').length },
      { id: 'accepted', label: 'Accepted', count: appsOnly.filter((r) => r.hqStatus === 'accepted').length },
      { id: 'rejected', label: 'Rejected', count: appsOnly.filter((r) => r.hqStatus === 'rejected').length },
      { id: 'pending', label: 'Payment pending', count: appsOnly.filter((r) => r.app?.status === 'pending').length },
      { id: 'cancelled', label: 'Cancelled', count: appsOnly.filter((r) => r.app?.status === 'cancelled').length },
    ];
  }, [unifiedRows]);

  const ivSubCounts = useMemo(() => {
    return [
      { id: 'all', label: 'All', count: interviewRows.length },
      { id: 'scheduled', label: 'Scheduled', count: interviewRows.filter((r) => r.ivStatus === 'scheduled').length },
      { id: 'done', label: 'Interviewed', count: interviewRows.filter((r) => r.ivStatus === 'done').length },
      { id: 'no_show', label: 'Did not join', count: interviewRows.filter((r) => r.ivStatus === 'no_show').length },
      { id: 'skipped', label: 'Skipped', count: interviewRows.filter((r) => r.ivStatus === 'skipped').length },
    ];
  }, [interviewRows]);

  const toEmailRows = useMemo(
    () => interviewRows.filter((r) => r.ivStatus === 'scheduled' && r.slotAt && !r.iv?.notifiedAt),
    [interviewRows]
  );

  const bulkHqEligible = useMemo(
    () => (tab === 'hq' ? visible.filter((r) => r.isPaidApp && r.app) : []),
    [tab, visible]
  );

  const seatN = Math.max(1, Number(seatsDraft) || ebSeats);
  const hasTie = rankedRows.length > seatN && rankedRows[seatN - 1].score === rankedRows[seatN].score;

  /* ---------------- Actions */
  const switchTab = (next) => {
    setTab(next);
    setPanel({ id: '', kind: '' });
    setPicked(new Set());
  };

  const togglePanel = (id, kind, row) => {
    if (panel.id === id && panel.kind === kind) {
      setPanel({ id: '', kind: '' });
      return;
    }
    if (kind === 'accept' && row) {
      setAcceptDraft({
        acceptedAt: row.acceptedAt ? row.acceptedAt.slice(0, 10) : todayIst(),
        expiresAt: row.expiresAt ? row.expiresAt.slice(0, 10) : '',
        ieteMemberId: row.ieteMemberId || '',
      });
    } else if (kind === 'reject' && row) {
      setRejectReason(row.app?.rejectionReason || '');
    } else if (kind === 'cert' && row) {
      setCertDraft({
        certificateTitle: row.app?.certificateTitle || row.active?.certificateTitle || '',
        certificateUrl: row.app?.certificateUrl || row.active?.certificateUrl || '',
      });
    }
    setPanel({ id, kind });
  };

  const openCall = (row) => {
    window.open(
      withName(row.iv?.callLink, interviewer.trim() ? `${interviewer.trim()} · IETE Panel` : 'IETE Interview Panel'),
      '_blank',
      'noopener'
    );
    setPanel({ id: row.id, kind: 'score' });
  };

  const confirmAcceptOne = (row) =>
    runAction(
      row.id,
      async () => {
        const res = await api('/api/admin?action=accept-member', {
          method: 'POST',
          body: { id: row.id, ...acceptDraft },
        });
        appStore.replace(res.record);
        activeStore.reload();
        loadBoard();
        setPanel({ id: '', kind: '' });
      },
      `${row.customer?.name || row.id} accepted by HQ & added to Active members.`
    );

  const confirmRejectOne = (row) =>
    runAction(
      row.id,
      async () => {
        const res = await api('/api/admin?action=reject-member', {
          method: 'POST',
          body: { id: row.id, reason: rejectReason },
        });
        appStore.replace(res.record);
        activeStore.reload();
        loadBoard();
        setPanel({ id: '', kind: '' });
        setRejectReason('');
      },
      `${row.customer?.name || row.id} rejected by HQ (removed from Active members & EB/Vault access).`
    );

  const handleBulkAccept = async ({ ids, acceptedAt, expiresAt, sendEmails }) => {
    const out = await runAction(
      'bulk-hq',
      async () => {
        const res = await api('/api/admin?action=bulk-accept-members', {
          method: 'POST',
          body: { ids, acceptedAt, expiresAt, sendEmails },
        });
        reloadAll();
        return res;
      },
      (res) => `Accepted ${res.accepted} application${res.accepted === 1 ? '' : 's'}${res.skipped ? ` (${res.skipped} skipped)` : ''}.`
    );
    return Boolean(out);
  };

  const handleBulkCard = (ids, issued) =>
    runAction(
      'bulk-hq',
      async () => {
        const res = await api('/api/admin?action=bulk-card-issued', {
          method: 'POST',
          body: { ids, issued },
        });
        appStore.reload();
        activeStore.reload();
        setPicked(new Set());
        return res;
      },
      (res) => `Marked ID card ${issued ? 'issued' : 'pending'} for ${res.updated} member${res.updated === 1 ? '' : 's'}.`
    );

  const toggleCardIssued = (row, issued) =>
    runAction(
      row.id,
      async () => {
        const out = await appStore.run('update', { id: row.id, patch: { cardIssued: issued } });
        activeStore.reload();
        return out;
      },
      issued ? 'HQ ID card marked issued.' : 'HQ ID card marked pending.'
    );

  const saveCert = (row) =>
    runAction(
      row.id,
      async () => {
        await appStore.run('update', { id: row.id, patch: certDraft });
        activeStore.reload();
        setPanel({ id: '', kind: '' });
      },
      'Certificate details saved.'
    );

  const saveHqId = (row, hqId) =>
    runAction(
      row.id,
      async () => {
        await appStore.run('update', { id: row.id, patch: { ieteMemberId: hqId } });
        activeStore.reload();
      },
      'HQ Member ID updated.'
    );

  const deleteAadhaarPhotos = (row) => {
    if (
      !window.confirm(
        `Permanently delete Aadhaar front & back photos from Google Drive for ${row.customer?.name || row.id}? (The masked last 4 digits will be kept.)`
      )
    ) {
      return;
    }
    runAction(
      row.id,
      async () => {
        const res = await api('/api/admin?action=delete-aadhaar', { method: 'POST', body: { id: row.id } });
        appStore.replace(res.record);
      },
      'Aadhaar photos deleted from Google Drive.'
    );
  };

  const changeEmail = (row) => {
    const current = row.customer?.email || '';
    const next = window.prompt(
      'Email for this student. Updates membership, active member, and interview/Vault login in one step.',
      current
    );
    if (next === null || !next.trim() || next.trim().toLowerCase() === current.toLowerCase()) return;
    runAction(
      row.id,
      async () => {
        await appStore.run('update', { id: row.id, patch: { contactEmail: next.trim() } });
        activeStore.reload();
        loadBoard();
      },
      'Email updated across membership, Active members, and interview/EB.'
    );
  };

  const submitOfflineMember = (e) => {
    e.preventDefault();
    runAction(
      'add-member',
      async () => {
        const data = await api('/api/admin?action=add-member', { method: 'POST', body: memberForm });
        appStore.add(data.record);
        if (memberForm.hqStatus === 'accepted') activeStore.reload();
        loadBoard();
        setTopCard('');
        setMemberForm({
          ...memberForm,
          name: '',
          rollNo: '',
          email: '',
          phone: '',
          amount: '',
          ieteMemberId: '',
          acceptedAt: '',
          note: '',
        });
      },
      memberForm.hqStatus === 'accepted'
        ? 'Active member added (also available on the interview/EB board).'
        : 'Applicant added (ready for scheduling & HQ review).'
    );
  };

  const submitManualEb = async (e) => {
    e.preventDefault();
    const out = await runIv('add-eb', 'add-eb', ebForm, `${ebForm.name} added to the Executive Board.`);
    if (out) {
      setEbForm({ name: '', rollNo: '', email: '', ebRole: '' });
      setTopCard('');
    }
  };

  const handleCsvFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImportText(String(reader.result || ''));
    reader.readAsText(file);
    e.target.value = '';
  };

  const runBulkImport = async () => {
    const validRows = parsedImport.rows.filter((r) => r._valid);
    if (!validRows.length) {
      showToast('No valid rows found (each row needs Name and Roll No.).', 'error');
      return;
    }
    setImporting(true);
    try {
      let totalImported = 0;
      let totalUpdated = 0;
      let totalSkipped = 0;
      const batchSize = 100;
      for (let i = 0; i < validRows.length; i += batchSize) {
        const chunk = validRows.slice(i, i + batchSize).map(({ _rowNum, _valid, ...rest }) => rest);
        const res = await api('/api/admin?action=import-active-members', { method: 'POST', body: { rows: chunk } });
        totalImported += res.imported || 0;
        totalUpdated += res.updated || 0;
        totalSkipped += res.skipped || 0;
      }
      showToast(
        `Imported ${totalImported} new, updated ${totalUpdated}${totalSkipped ? `, skipped ${totalSkipped}` : ''}.`
      );
      setImportText('');
      setTopCard('');
      setTab('active');
      reloadAll();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setImporting(false);
    }
  };

  /* ---------------- Context-aware CSV export */
  const exportCsv = () => {
    if (tab === 'hq') {
      const rows = [[
        'Email',
        'Name of the Student (As per SSC)',
        'Official E-mail',
        'Roll number',
        "Father's name (As per SSC)",
        'Date of Birth',
        'Residential Address',
        'Contact number',
        'Year of study',
        'Branch',
        'Section',
        'Photo (Passport Size Drive Link)',
        'Name of the Student (As per Aadhaar card)',
        'Aadhaar number',
        'Aadhaar Front Photo Link',
        'Aadhaar Back Photo Link',
        'Application ID',
        'HQ Status',
        'EB Status',
        'EB Post',
        'HQ Card Issued',
        'Payment Status',
        'Plan',
        'Amount',
        'Applied On',
      ]];
      unifiedRows
        .filter((r) => r.app)
        .forEach((r) => {
          const a = r.app;
          const c = a.customer || {};
          rows.push([
            c.email || '',
            c.sscName || c.name || '',
            c.officialEmail || '',
            c.rollNo || '',
            c.fatherName || '',
            c.dob || '',
            c.address || '',
            c.phone || '',
            c.year || '',
            c.branch || '',
            c.section || '',
            a.kyc?.passport?.webViewLink || '',
            c.aadharName || '',
            c.aadharNumber || c.aadharMasked || '',
            a.kyc?.aadhaarFront?.webViewLink || '',
            a.kyc?.aadhaarBack?.webViewLink || '',
            a.id,
            a.hqStatus || 'applied',
            r.isEb ? 'Executive Board' : r.iv?.ebStatus === 'not_selected' ? 'Member' : '',
            r.ebRole || '',
            r.cardIssued ? 'yes' : 'no',
            a.status + (a.paymentMode === 'simulator' ? ' (test)' : ''),
            a.planName,
            a.amount,
            a.appliedAt || a.createdAt,
          ]);
        });
      downloadTextFile('cbit-iete-hq-applications.csv', toCsv(rows), 'text/csv;charset=utf-8');
      return;
    }

    if (tab === 'active') {
      const rows = [[
        'Application ID', 'IETE HQ ID', 'Activated On', 'Valid Until', 'EB Status', 'EB Post',
        'Name', 'Roll number', 'Email', 'Phone', 'Branch', 'Year', 'Plan', 'Card Issued', 'Source',
      ]];
      activeMemberRows.forEach((r) => {
        const c = r.customer || {};
        rows.push([
          r.id, r.ieteMemberId, r.acceptedAt, r.expiresAt, r.isEb ? 'Executive Board' : 'Member', r.ebRole,
          c.sscName || c.name, c.rollNo, c.email, c.phone, c.branch, c.year, r.planName,
          r.cardIssued ? 'yes' : 'no', r.active?.source || 'hq_accepted',
        ]);
      });
      downloadTextFile('cbit-iete-active-members.csv', toCsv(rows), 'text/csv;charset=utf-8');
      return;
    }

    // Combined master export for All / Interviews / Ranking & EB
    const rows = [[
      'Name', 'Roll No', 'Email', 'Phone', 'Year', 'Branch', 'Plan',
      'Interview Time (IST)', 'Interview Status', 'Score /100', 'Rank',
      'Role (EB / Member)', 'EB Post', 'HQ Status', 'IETE HQ ID', 'HQ Card Issued',
    ]];
    allRoster.forEach((r) => {
      const c = r.customer || {};
      rows.push([
        c.sscName || c.name || '',
        c.rollNo || '',
        c.email || '',
        c.phone || '',
        c.year || '',
        c.branch || '',
        r.planName || '',
        fmtSlot(r.slotAt),
        IV_STATUS[r.ivStatus]?.label || (r.inRound ? 'To schedule' : ''),
        r.score ?? '',
        r.rank ?? '',
        r.isEb ? 'Executive Board' : r.isActive ? 'Member' : '',
        r.ebRole || '',
        r.hqStatus || '',
        r.ieteMemberId || '',
        r.cardIssued ? 'yes' : 'no',
      ]);
    });
    downloadTextFile(`cbit-iete-members-eb-${settings?.round || 'all'}.csv`, toCsv(rows), 'text/csv;charset=utf-8');
  };

  const setMember = (key) => ({ value: memberForm[key], onChange: (v) => setMemberForm({ ...memberForm, [key]: v }) });
  const setEb = (key) => ({ value: ebForm[key], onChange: (v) => setEbForm({ ...ebForm, [key]: v }) });
  const isLoading = appStore.loading || activeStore.loading || boardLoading;
  const anyError = appStore.error || activeStore.error || boardError;

  return (
    <>
      <PageHeader
        title="ISF Members & EB"
        text="Full cycle in one place: receive applications → schedule interviews → pick the top Executive Board → approve all members with HQ & track cards. Only published EB members can buy from the IETE Vault."
      >
        <Button icon={RefreshCw} spin={isLoading} onClick={reloadAll}>Refresh</Button>
        <Button icon={Download} onClick={exportCsv}>Export CSV</Button>
        <Button icon={Upload} onClick={() => setTopCard(topCard === 'import' ? '' : 'import')}>Import CSV</Button>
        <Button icon={UserPlus} onClick={() => setTopCard(topCard === 'add-member' ? '' : 'add-member')}>Add member</Button>
        <Button icon={Settings2} onClick={() => setTopCard(topCard === 'settings' ? '' : 'settings')}>Settings</Button>
      </PageHeader>

      {/* Slim 2-card live control strip */}
      <div className="adm-hub-controls">
        <div className="adm-card adm-hub-ctrl">
          <div className="adm-hub-ctrl-info">
            <div className="adm-hub-ctrl-title">
              <strong>Applications</strong>
              {applicationsOpen ? (
                <Badge tone="ok" icon={CheckCircle2}>Receiving</Badge>
              ) : (
                <Badge tone="bad" icon={XCircle}>Stopped</Badge>
              )}
            </div>
            <span className="adm-muted">
              {applicationsOpen
                ? 'Students can apply & upload KYC on /membership.'
                : 'New applications & KYC uploads are paused.'}
            </span>
          </div>
          <Button
            size="sm"
            variant={applicationsOpen ? 'danger' : 'success'}
            icon={applicationsOpen ? XCircle : CheckCircle2}
            onClick={toggleApplications}
          >
            {applicationsOpen ? 'Stop applications' : 'Receive applications'}
          </Button>
        </div>

        <div className="adm-card adm-hub-ctrl">
          <div className="adm-hub-ctrl-info">
            <div className="adm-hub-ctrl-title">
              <strong>EB Results &amp; Vault</strong>
              {published ? (
                <Badge tone="ok" icon={Eye}>Published</Badge>
              ) : (
                <Badge tone="wait" icon={EyeOff}>Hidden</Badge>
              )}
            </div>
            <span className="adm-muted">
              Round {settings?.round || '—'} · Top {ebSeats} EB · Vault {published ? 'open to EB' : 'closed'}.
            </span>
          </div>
          <Button
            size="sm"
            variant={published ? 'secondary' : 'success'}
            icon={published ? EyeOff : Eye}
            disabled={!settings || busyKey === 'publish'}
            onClick={() =>
              (published ||
                window.confirm(
                  'Publish Executive Board results? Selected students will see their result in the portal and the IETE Vault opens to them.'
                )) &&
              runIv(
                'publish',
                'settings',
                { settings: { resultsPublished: !published } },
                published ? 'Results hidden and Vault closed.' : 'Results published! Vault is now open to EB.'
              )
            }
          >
            {published ? 'Hide results' : 'Publish results'}
          </Button>
        </div>
      </div>

      {/* Expandable top panels (Settings / Import / Add member / Add manual EB) */}
      {topCard === 'settings' && settings && (
        <RoundSettings
          key={JSON.stringify(settings)}
          settings={settings}
          runIv={runIv}
          busy={busyKey}
          onClose={() => setTopCard('')}
        />
      )}

      {topCard === 'import' && (
        <div className="adm-card adm-card--edit">
          <div className="adm-card-head">
            <h3>Import active members (CSV)</h3>
            <Button size="icon" icon={X} aria-label="Close" title="Close" onClick={() => setTopCard('')} />
          </div>
          <p className="adm-head-text">
            Upload a <strong>.csv</strong> from Excel or Google Sheets, or paste rows below. Only{' '}
            <strong>Name</strong> and <strong>Roll No.</strong> are required.
          </p>
          <Field
            label="Rows from your spreadsheet"
            rows={5}
            value={importText}
            onChange={setImportText}
            placeholder={'name,rollNo,email,phone,branch,year,ieteMemberId,acceptedAt,expiresAt\nSai Charan,160123735042,sai@cbit.ac.in,9876543210,ECE,3rd Year,ISF-2026-001,2026-02-15,2028-02-15'}
          />
          {parsedImport.rows.length > 0 && (
            <div className="text-xs font-semibold">
              <span className="adm-ok">{parsedImport.validCount} ready</span>
              {parsedImport.invalidCount > 0 && (
                <span className="adm-bad"> · {parsedImport.invalidCount} skipped (missing Name or Roll No.)</span>
              )}
            </div>
          )}
          <FormActions onCancel={() => setTopCard('')}>
            <Button
              icon={Download}
              onClick={() =>
                downloadTextFile('iete-active-members-template.csv', MEMBER_CSV_TEMPLATE, 'text/csv;charset=utf-8')
              }
            >
              Template
            </Button>
            <FileButton icon={Upload} accept=".csv,text/csv,.tsv,.txt" onChange={handleCsvFile}>
              Choose .csv
            </FileButton>
            <Button variant="primary" disabled={importing || parsedImport.validCount === 0} onClick={runBulkImport}>
              {importing ? 'Importing...' : `Import ${parsedImport.validCount || ''}`}
            </Button>
          </FormActions>
        </div>
      )}

      {topCard === 'add-member' && (
        <form onSubmit={submitOfflineMember} className="adm-card adm-card--edit">
          <div className="adm-card-head">
            <h3>Add a member who paid offline</h3>
            <Button size="icon" icon={X} aria-label="Close" title="Close" onClick={() => setTopCard('')} />
          </div>
          <div className="adm-fields adm-fields--3">
            <Field label="Full name" required {...setMember('name')} />
            <Field label="Roll No" required {...setMember('rollNo')} />
            <Field label="Year" placeholder="e.g. 2nd Year" {...setMember('year')} />
            <Field
              label="Branch"
              options={CBIT_BRANCHES.map((b) => [b.value, b.label])}
              allowCustom
              customLabel="Choose another…"
              customPlaceholder="e.g. M.Tech VLSI, Visiting Student"
              {...setMember('branch')}
            />
            <Field label="Email" {...setMember('email')} />
            <Field label="Phone" {...setMember('phone')} />
            <Field label="Amount paid (₹)" {...setMember('amount')} />
            <Field
              label="Plan"
              options={[['', 'Not set'], ...siteData.membershipPlans.map((p) => [p.id, p.name])]}
              {...setMember('planId')}
            />
            <Field
              label="HQ status"
              options={[['applied', 'Awaiting HQ'], ['accepted', 'Already accepted (active)']]}
              {...setMember('hqStatus')}
            />
            <Field label="IETE HQ member ID" placeholder="Optional" {...setMember('ieteMemberId')} />
            <Field label="Note" wide placeholder="e.g. paid cash 12 Jan" {...setMember('note')} />
          </div>
          <FormActions onCancel={() => setTopCard('')}>
            <Button type="submit" variant="primary" disabled={busyKey === 'add-member'}>Save member</Button>
          </FormActions>
        </form>
      )}

      {topCard === 'add-eb' && (
        <form onSubmit={submitManualEb} className="adm-card adm-card--edit">
          <div className="adm-card-head">
            <h3>Add an Executive Board member by hand</h3>
            <Button size="icon" icon={X} aria-label="Close" title="Close" onClick={() => setTopCard('')} />
          </div>
          <p className="adm-muted">
            For existing office bearers who didn&apos;t apply through this site. They must sign in with this email to buy from the IETE Vault.
          </p>
          <div className="adm-fields">
            <Field label="Name" required {...setEb('name')} />
            <Field label="Roll number" {...setEb('rollNo')} />
            <Field label="Login email" type="email" required {...setEb('email')} />
            <Field label="Post" placeholder="e.g. Chairperson, Treasurer" {...setEb('ebRole')} />
          </div>
          <FormActions onCancel={() => setTopCard('')}>
            <Button type="submit" variant="primary" disabled={busyKey === 'add-eb'}>Add to EB</Button>
          </FormActions>
        </form>
      )}

      {/* Main flow tabs */}
      <Tabs items={stageTabs} value={tab} onChange={switchTab} label="Member and EB workflow stage" />

      {/* Sub-filters per stage */}
      {tab === 'interviews' && (
        <div className="adm-hub-subfilters">
          <Tabs items={ivSubCounts} value={ivSub} onChange={(v) => { setIvSub(v); setPanel({ id: '', kind: '' }); }} label="Interview status" />
          {ivSub === 'scheduled' && (
            <Button
              size="sm"
              icon={Send}
              disabled={!toEmailRows.length || busyKey === 'notify' || !emailAvailable}
              title={emailAvailable ? '' : 'Email is not set up on the server (BREVO_API_KEY)'}
              onClick={() =>
                window.confirm(`Email interview times to ${toEmailRows.length} student${toEmailRows.length === 1 ? '' : 's'}?`) &&
                runIv('notify', 'notify', {}, (d) => `Emailed ${d.sent} student${d.sent === 1 ? '' : 's'}.`)
              }
            >
              Email times ({toEmailRows.length})
            </Button>
          )}
        </div>
      )}

      {tab === 'eb' && (
        <>
          <div className="adm-card">
            <div className="adm-iv-bulk">
              <label className="adm-iv-seats">
                <span className="adm-label">Top seats</span>
                <input
                  className="adm-input"
                  type="number"
                  min="1"
                  max="200"
                  value={seatsDraft}
                  onChange={(e) => setSeatsDraft(e.target.value)}
                />
              </label>
              <Button
                variant="primary"
                icon={Trophy}
                disabled={!rankedRows.length || busyKey === 'top'}
                onClick={() =>
                  window.confirm(
                    `Mark the top ${seatN} scored applicants as Executive Board and the rest as regular members?`
                  ) &&
                  runIv('top', 'select-top', { seats: seatN }, (d) => `${d.selected} selected for Executive Board.`)
                }
              >
                Select top {seatN}
              </Button>
              <Button icon={UserPlus} onClick={() => setTopCard(topCard === 'add-eb' ? '' : 'add-eb')}>
                Add EB member
              </Button>
            </div>
            {hasTie && (
              <p className="adm-warn">
                Rank {seatN} and rank {seatN + 1} are tied at {rankedRows[seatN].score} / 100. Decide between them by hand below.
              </p>
            )}
          </div>
          <div className="adm-hub-subfilters">
            <Tabs
              items={[
                { id: 'ranking', label: 'Ranking', count: rankedRows.length },
                { id: 'selected', label: 'Executive Board', count: ebSelectedRows.length },
              ]}
              value={ebSub}
              onChange={(v) => { setEbSub(v); setPanel({ id: '', kind: '' }); }}
              label="Executive Board view"
            />
          </div>
        </>
      )}

      {tab === 'to_schedule' && toScheduleRows.length > 0 && settings && (
        <BulkScheduler
          settings={settings}
          picked={picked}
          setPicked={setPicked}
          waiting={toScheduleRows}
          runIv={runIv}
          busy={busyKey}
        />
      )}

      {tab === 'hq' && (
        <>
          <div className="adm-hub-subfilters">
            <Tabs
              items={hqSubCounts}
              value={hqSub}
              onChange={(v) => { setHqSub(v); setPicked(new Set()); setPanel({ id: '', kind: '' }); }}
              label="HQ approval status"
            />
          </div>
          {bulkHqEligible.length > 0 && (
            <BulkHqBar
              eligible={bulkHqEligible}
              picked={picked}
              setPicked={setPicked}
              emailAvailable={emailAvailable}
              busy={busyKey === 'bulk-hq'}
              onBulkAccept={handleBulkAccept}
              onBulkCard={handleBulkCard}
            />
          )}
        </>
      )}

      <SearchBar
        value={search}
        onChange={setSearch}
        placeholder="Search by name, roll number, email, phone, HQ ID or EB post"
      />

      {anyError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{anyError}</div>
      )}

      {visible.length === 0 ? (
        <div className="adm-list adm-empty">
          {isLoading ? 'Loading...' : 'No students in this view.'}
        </div>
      ) : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <colgroup>
              <col className="adm-col-id" />
              <col />
              <col className="adm-col-status adm-col-status--wide" />
              <col className="adm-col-actions adm-col-actions--wide" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">
                  {tab === 'eb' && ebSub === 'ranking'
                    ? 'Rank'
                    : tab === 'to_schedule' || tab === 'interviews'
                      ? 'Interview'
                      : 'ID / Date'}
                </th>
                <th scope="col">Student</th>
                <th scope="col">EB &amp; HQ Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const c = row.customer || {};
                const st = IV_STATUS[row.ivStatus];
                const open = panel.id === row.id ? panel.kind : '';
                const isBusy = busyKey === row.id;
                const cut =
                  tab === 'eb' &&
                  ebSub === 'ranking' &&
                  row.rank === seatN &&
                  visible.some((x) => x.rank === seatN + 1);
                const showCheckbox =
                  tab === 'to_schedule' || (tab === 'hq' && row.isPaidApp && Boolean(row.app));

                return (
                  <React.Fragment key={row.id}>
                    <tr className={`adm-row ${cut ? 'adm-iv-cut' : ''}`}>
                      {/* Column 1: ID / Rank / Slot */}
                      <td>
                        {showCheckbox && (
                          <label className="adm-check mb-1.5">
                            <input
                              type="checkbox"
                              checked={picked.has(row.id)}
                              onChange={(e) => {
                                const next = new Set(picked);
                                if (e.target.checked) next.add(row.id);
                                else next.delete(row.id);
                                setPicked(next);
                              }}
                            />
                            Select
                          </label>
                        )}
                        {tab === 'eb' && ebSub === 'ranking' ? (
                          <div className="adm-iv-rank">#{row.rank}</div>
                        ) : tab === 'interviews' && row.slotAt ? (
                          <>
                            <div className="adm-id">{fmtTime(row.slotAt)}</div>
                            <div className="adm-muted">
                              {fmtSlot(row.slotAt).replace(/,?\s*\d{1,2}:\d{2}.*$/, '')}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="adm-id">{row.ieteMemberId || (row.isManualEb ? 'Manual EB' : row.id)}</div>
                            {row.ieteMemberId && <div className="adm-muted">App: {row.id}</div>}
                            <div className="adm-muted">
                              {row.isActive
                                ? `Active ${fmtShortDate(row.acceptedAt)}`
                                : fmtShortDate(row.appliedAt)}
                            </div>
                            {row.isActive && row.expiresAt && (
                              <div className="adm-muted">Exp {fmtShortDate(row.expiresAt)}</div>
                            )}
                          </>
                        )}
                      </td>

                      {/* Column 2: Student identity */}
                      <td>
                        <strong>{c.sscName || c.name || '—'}</strong>
                        <div>
                          {[c.rollNo, [c.branch, c.year].filter(Boolean).join(' '), c.section && `Sec ${c.section}`]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        {c.email && <div>{c.email}</div>}
                        {c.phone && <div className="adm-muted">{c.phone}</div>}
                        {c.wing && <div className="adm-muted">Wing: {c.wing}</div>}
                        {row.ebRole && <div className="adm-ok">EB Post: {row.ebRole}</div>}
                        {row.app?.rejectionReason && (
                          <div className="adm-bad">HQ Reason: {row.app.rejectionReason}</div>
                        )}
                      </td>

                      {/* Column 3: Both tracks cleanly stacked */}
                      <td>
                        <div className="adm-hub-tracks">
                          {/* Track A: Interview & EB */}
                          {row.inRound && (
                            <div className="adm-badges">
                              {row.score !== null && (
                                <Badge tone="info" icon={Star}>{row.score}/100</Badge>
                              )}
                              {row.isEb ? (
                                <Badge tone="ok" icon={Award}>EB</Badge>
                              ) : row.iv?.ebStatus === 'not_selected' ? (
                                <Badge>Member</Badge>
                              ) : st ? (
                                <Badge tone={st.tone} icon={st.icon}>{st.label}</Badge>
                              ) : (
                                <Badge>To schedule</Badge>
                              )}
                            </div>
                          )}

                          {/* Track B: HQ & Card */}
                          <div className="adm-badges">
                            {row.isManualEb && !row.app && !row.active ? (
                              <Badge tone="info">Manual EB</Badge>
                            ) : row.hqStatus === 'accepted' ? (
                              <>
                                <Badge tone="ok" icon={CheckCircle2}>HQ accepted</Badge>
                                {row.cardIssued ? (
                                  <Badge tone="ok" icon={IdCard}>Card issued</Badge>
                                ) : (
                                  <Badge>Card pending</Badge>
                                )}
                              </>
                            ) : row.hqStatus === 'rejected' ? (
                              <Badge tone="bad" icon={XCircle}>HQ rejected</Badge>
                            ) : row.isPaidApp ? (
                              <>
                                <Badge tone="wait" icon={Clock}>Awaiting HQ</Badge>
                                <PaymentBadge rec={row.app} />
                              </>
                            ) : (
                              <PaymentBadge rec={row.app} />
                            )}
                          </div>

                          {row.amount > 0 && tab === 'hq' && (
                            <div className="adm-amount">{rupees(row.amount)}</div>
                          )}

                          {(row.isPaidApp || row.isActive) && row.app && (
                            <label className="adm-check mt-1">
                              <input
                                type="checkbox"
                                checked={row.cardIssued}
                                disabled={isBusy}
                                onChange={(e) => toggleCardIssued(row, e.target.checked)}
                              />
                              HQ card issued
                            </label>
                          )}
                        </div>
                      </td>

                      {/* Column 4: Contextual actions */}
                      <td>
                        <Actions>
                          {/* Interview actions */}
                          {row.inRound && row.ivStatus === 'scheduled' && (
                            <Button size="sm" variant="primary" icon={Video} onClick={() => openCall(row)}>
                              Join call
                            </Button>
                          )}
                          {row.inRound && !row.isManualEb && (tab === 'interviews' || tab === 'eb' || row.slotAt || row.score !== null) && (
                            <Button size="sm" icon={Star} onClick={() => togglePanel(row.id, 'score', row)}>
                              Score
                            </Button>
                          )}
                          {row.inRound && !row.isManualEb && (tab === 'to_schedule' || tab === 'interviews') && (
                            <Button size="sm" icon={Clock} onClick={() => togglePanel(row.id, 'time', row)}>
                              {row.slotAt ? 'Time' : 'Set time'}
                            </Button>
                          )}
                          {row.inRound && row.ivStatus === 'scheduled' && tab === 'interviews' && (
                            <Button
                              size="sm"
                              icon={UserX}
                              disabled={isBusy}
                              onClick={() =>
                                runIv(
                                  row.iv.candidateId,
                                  'update',
                                  { id: row.iv.candidateId, patch: { status: 'no_show' } },
                                  `${c.name} marked Did not join.`
                                )
                              }
                            >
                              No show
                            </Button>
                          )}
                          {row.inRound && row.ivStatus === 'scheduled' && emailAvailable && tab === 'interviews' && (
                            <Button
                              size="sm"
                              icon={Send}
                              disabled={isBusy}
                              onClick={() =>
                                runIv(
                                  row.iv.candidateId,
                                  'notify',
                                  { ids: [row.iv.candidateId] },
                                  (d) => (d.sent ? `Time emailed to ${c.name}.` : 'Email failed.')
                                )
                              }
                            >
                              {row.iv?.notifiedAt ? 'Re-email' : 'Email'}
                            </Button>
                          )}
                          {tab === 'to_schedule' && row.inRound && (
                            <Button
                              size="sm"
                              icon={X}
                              disabled={isBusy}
                              onClick={() =>
                                runIv(
                                  row.iv.candidateId,
                                  'update',
                                  { id: row.iv.candidateId, patch: { status: 'skipped' } },
                                  `${c.name} moved to Skipped (under Interviews).`
                                )
                              }
                            >
                              Skip
                            </Button>
                          )}
                          {tab === 'interviews' && row.ivStatus === 'skipped' && (
                            <Button
                              size="sm"
                              icon={Undo2}
                              disabled={isBusy}
                              onClick={() =>
                                runIv(
                                  row.iv.candidateId,
                                  'update',
                                  { id: row.iv.candidateId, patch: { status: row.slotAt ? 'scheduled' : '' } },
                                  `${c.name} brought back.`
                                )
                              }
                            >
                              Bring back
                            </Button>
                          )}

                          {/* EB selection actions */}
                          {row.inRound && (tab === 'eb' || tab === 'all' || tab === 'active') && (
                            row.isEb ? (
                              <>
                                <Button size="sm" icon={Award} onClick={() => togglePanel(row.id, 'role', row)}>
                                  {row.ebRole ? 'Post' : 'Set post'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="danger"
                                  icon={UserMinus}
                                  disabled={isBusy}
                                  onClick={() =>
                                    window.confirm(`Remove ${c.name} from the Executive Board?`) &&
                                    runIv(
                                      row.iv.candidateId,
                                      'update',
                                      {
                                        id: row.iv.candidateId,
                                        patch: { ebStatus: row.isManualEb ? '' : 'not_selected' },
                                      },
                                      `${c.name} removed from Executive Board.`
                                    )
                                  }
                                >
                                  Remove EB
                                </Button>
                              </>
                            ) : (tab === 'eb' || (tab === 'all' && row.hqStatus !== 'rejected')) && (
                              <Button
                                size="sm"
                                variant="success"
                                icon={UserPlus}
                                disabled={isBusy}
                                onClick={() =>
                                  runIv(
                                    row.iv.candidateId,
                                    'update',
                                    { id: row.iv.candidateId, patch: { ebStatus: 'selected' } },
                                    `${c.name} added to Executive Board.`
                                  )
                                }
                              >
                                Make EB
                              </Button>
                            )
                          )}

                          {/* HQ & Card actions */}
                          {row.app && row.isPaidApp && row.hqStatus !== 'accepted' && (tab === 'hq' || tab === 'all') && (
                            <Button size="sm" variant="success" icon={Check} disabled={isBusy} onClick={() => togglePanel(row.id, 'accept', row)}>
                              Accept HQ
                            </Button>
                          )}
                          {row.app && (row.isPaidApp || row.isActive) && row.hqStatus !== 'rejected' && (tab === 'hq' || tab === 'active') && (
                            <Button size="sm" variant="danger" icon={X} disabled={isBusy} onClick={() => togglePanel(row.id, 'reject', row)}>
                              Reject HQ
                            </Button>
                          )}
                          {row.app && (tab === 'hq' || tab === 'active' || tab === 'all') && (
                            <Button size="sm" onClick={() => togglePanel(row.id, 'kyc', row)}>
                              Form &amp; photos
                            </Button>
                          )}
                          {row.app && (tab === 'hq' || tab === 'active') && (
                            <>
                              <Button size="sm" onClick={() => togglePanel(row.id, 'cert', row)}>
                                Certificate
                              </Button>
                              <Button size="sm" onClick={() => togglePanel(row.id, 'hqId', row)}>
                                HQ ID
                              </Button>
                            </>
                          )}
                          {row.app && row.app.status === 'pending' && (
                            <>
                              {row.app.razorpayOrderId && (
                                <Button
                                  size="sm"
                                  icon={CreditCard}
                                  disabled={isBusy}
                                  onClick={() =>
                                    runAction(
                                      row.id,
                                      () => appStore.run('recheck', { id: row.id }),
                                      (o) => o?.message || 'Status updated from Razorpay.'
                                    ).then(() => reloadAll())
                                  }
                                >
                                  Re-check
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="danger"
                                icon={X}
                                disabled={isBusy}
                                onClick={() =>
                                  runAction(row.id, () => appStore.run('update', { id: row.id, patch: { status: 'cancelled' } }), 'Marked cancelled.')
                                }
                              >
                                Cancel
                              </Button>
                            </>
                          )}
                          {row.app && row.app.status === 'cancelled' && (
                            <Button
                              size="sm"
                              variant="danger"
                              icon={Trash2}
                              disabled={isBusy}
                              onClick={() =>
                                window.confirm(`Delete ${row.id}?`) &&
                                runAction(row.id, async () => {
                                  await appStore.run('delete', { id: row.id });
                                  appStore.remove(row.id);
                                }, 'Deleted.')
                              }
                            >
                              Delete
                            </Button>
                          )}
                          {row.app && (
                            <Button size="sm" icon={Mail} disabled={isBusy} onClick={() => changeEmail(row)}>
                              Email
                            </Button>
                          )}
                        </Actions>
                      </td>
                    </tr>

                    {/* Expandable inline panels */}
                    {open && (
                      <tr className="adm-panel-row">
                        <td colSpan={4}>
                          <div className={`adm-panel ${open === 'accept' ? 'adm-panel--ok' : open === 'reject' ? 'adm-panel--bad' : ''}`}>
                            <h3>
                              {open === 'score' && `Score sheet: ${c.name}`}
                              {open === 'time' && `Interview time: ${c.name}`}
                              {open === 'role' && `Executive Board post: ${c.name}`}
                              {open === 'accept' && `Accept ${c.name} by IETE HQ`}
                              {open === 'reject' && `Reject ${c.name} by IETE HQ (removes from Active members & EB/Vault)`}
                              {open === 'kyc' && `Application form & private photos: ${c.name}`}
                              {open === 'cert' && `Membership certificate: ${c.name}`}
                              {open === 'hqId' && `IETE HQ Member ID: ${c.name}`}
                            </h3>

                            {open === 'score' && row.iv && settings && (
                              <ScoreSheet
                                ivRow={row.iv}
                                settings={settings}
                                interviewer={interviewer}
                                setInterviewer={setInterviewer}
                                runIv={runIv}
                                busy={busyKey}
                              />
                            )}
                            {open === 'time' && row.iv && settings && (
                              <SlotEditor
                                ivRow={row.iv}
                                settings={settings}
                                runIv={runIv}
                                busy={busyKey}
                                onDone={() => setPanel({ id: '', kind: '' })}
                              />
                            )}
                            {open === 'role' && row.iv && (
                              <RoleEditor
                                ivRow={row.iv}
                                runIv={runIv}
                                busy={busyKey}
                                onDone={() => setPanel({ id: '', kind: '' })}
                              />
                            )}
                            {open === 'accept' && (
                              <>
                                <div className="adm-fields adm-fields--3">
                                  <Field
                                    label="Accepted on"
                                    type="date"
                                    value={acceptDraft.acceptedAt}
                                    onChange={(v) => setAcceptDraft({ ...acceptDraft, acceptedAt: v })}
                                  />
                                  <Field
                                    label="Expires on (blank = auto from plan)"
                                    type="date"
                                    value={acceptDraft.expiresAt}
                                    onChange={(v) => setAcceptDraft({ ...acceptDraft, expiresAt: v })}
                                  />
                                  <Field
                                    label="IETE HQ member ID (optional)"
                                    placeholder="e.g. ISF-2026-104"
                                    value={acceptDraft.ieteMemberId}
                                    onChange={(v) => setAcceptDraft({ ...acceptDraft, ieteMemberId: v })}
                                  />
                                </div>
                                <FormActions onCancel={() => setPanel({ id: '', kind: '' })}>
                                  <Button variant="success" icon={Check} disabled={isBusy} onClick={() => confirmAcceptOne(row)}>
                                    Confirm accept
                                  </Button>
                                </FormActions>
                              </>
                            )}
                            {open === 'reject' && (
                              <>
                                <Field
                                  label="Reason shown to student (optional)"
                                  placeholder="e.g. Incomplete form or mismatch in ID card"
                                  value={rejectReason}
                                  onChange={setRejectReason}
                                />
                                <FormActions onCancel={() => setPanel({ id: '', kind: '' })}>
                                  <Button variant="danger-solid" icon={X} disabled={isBusy} onClick={() => confirmRejectOne(row)}>
                                    Confirm reject
                                  </Button>
                                </FormActions>
                              </>
                            )}
                            {open === 'kyc' && row.app && (
                              <>
                                <div className="adm-fields adm-fields--3">
                                  {[
                                    ['Name (SSC)', c.sscName || c.name],
                                    ["Father's name", c.fatherName],
                                    ['Date of birth', c.dob],
                                    ['Personal email', c.email],
                                    ['Official email', c.officialEmail],
                                    ['Contact number', c.phone],
                                    ['Year, branch, section', [c.year, c.branch, c.section && `Sec ${c.section}`].filter(Boolean).join(' · ')],
                                    ['Name (Aadhaar)', c.aadharName],
                                  ].map(([label, val]) => (
                                    <div key={label}>
                                      <div className="adm-muted">{label}</div>
                                      <strong>{val || '—'}</strong>
                                    </div>
                                  ))}
                                  <div>
                                    <div className="adm-muted">Aadhaar number</div>
                                    <strong>{(revealAadharId === row.id && c.aadharNumber) || c.aadharMasked || '—'}</strong>
                                    {c.aadharNumber && (
                                      <button
                                        type="button"
                                        onClick={() => setRevealAadharId(revealAadharId === row.id ? '' : row.id)}
                                        className="adm-link ml-2"
                                      >
                                        {revealAadharId === row.id ? 'Hide' : 'Show'}
                                      </button>
                                    )}
                                  </div>
                                  <div className="adm-wide">
                                    <div className="adm-muted">Residential address</div>
                                    <strong>{c.address || '—'}</strong>
                                  </div>
                                  {[
                                    ['passport', 'Passport size photo'],
                                    ['aadhaarFront', 'Aadhaar front'],
                                    ['aadhaarBack', 'Aadhaar back'],
                                  ].map(([slot, label]) => {
                                    const meta = row.app.kyc?.[slot];
                                    return (
                                      <div key={slot}>
                                        <div className="adm-card-head mb-1">
                                          <span className="adm-muted">{label}</span>
                                          {meta?.webViewLink && (
                                            <a href={meta.webViewLink} target="_blank" rel="noopener noreferrer" className="adm-link">
                                              Open in Drive
                                            </a>
                                          )}
                                        </div>
                                        {meta?.fileId ? (
                                          <img
                                            src={`/api/admin?action=kyc-file&id=${encodeURIComponent(row.id)}&slot=${slot}`}
                                            alt={label}
                                            className="w-full h-36 object-cover rounded-lg border border-slate-200 bg-white"
                                          />
                                        ) : (
                                          <div className="w-full h-36 rounded-lg border border-dashed border-slate-200 bg-white flex items-center justify-center adm-muted">
                                            {slot !== 'passport' && row.app.aadhaarPurgedAt ? 'Deleted after review' : 'No photo uploaded'}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                                <FormActions onCancel={() => setPanel({ id: '', kind: '' })} cancelLabel="Close">
                                  {(row.app.kyc?.aadhaarFront?.fileId || row.app.kyc?.aadhaarBack?.fileId || c.aadharNumber) && (
                                    <Button variant="danger" icon={Trash2} disabled={isBusy} onClick={() => deleteAadhaarPhotos(row)}>
                                      Delete Aadhaar details
                                    </Button>
                                  )}
                                </FormActions>
                              </>
                            )}
                            {open === 'cert' && (
                              <>
                                <div className="adm-fields">
                                  <Field
                                    label="Title"
                                    placeholder="Certificate of Membership"
                                    value={certDraft.certificateTitle}
                                    onChange={(v) => setCertDraft({ ...certDraft, certificateTitle: v })}
                                  />
                                  <Field
                                    label="Official PDF or Drive link (optional)"
                                    type="url"
                                    placeholder="https://drive.google.com/..."
                                    value={certDraft.certificateUrl}
                                    onChange={(v) => setCertDraft({ ...certDraft, certificateUrl: v })}
                                  />
                                </div>
                                <FormActions onCancel={() => setPanel({ id: '', kind: '' })}>
                                  <Button variant="primary" disabled={isBusy} onClick={() => saveCert(row)}>
                                    Save certificate
                                  </Button>
                                </FormActions>
                              </>
                            )}
                            {open === 'hqId' && (
                              <HqIdEditor
                                row={row}
                                busy={isBusy}
                                onSave={(hqId) => saveHqId(row, hqId)}
                                onDone={() => setPanel({ id: '', kind: '' })}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
