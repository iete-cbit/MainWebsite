import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  RefreshCw,
  Download,
  Search,
  CheckCircle2,
  Clock,
  XCircle,
  FlaskConical,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  UserPlus,
  Check,
  X,
  MessageSquare,
  UserCheck,
  PackageCheck,
  Upload,
} from 'lucide-react';
import { api } from '../../utils/api';
import { downloadTextFile } from '../../utils/cmsExport';
import { useSiteData } from '../../context/SiteDataContext';

/* ---------------------------------------------------------------- helpers */

export function useRecords(kind) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api(`/api/admin?action=records&kind=${kind}`);
      setRecords(data.records);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    reload();
  }, [reload]);

  const replace = (rec) => setRecords((prev) => prev.map((r) => (r.id === rec.id ? rec : r)));
  const remove = (id) => setRecords((prev) => prev.filter((r) => r.id !== id));
  const add = (rec) => setRecords((prev) => [rec, ...prev]);

  /** Runs an admin action and updates the list with the returned record. */
  const run = async (action, body) => {
    const data = await api(`/api/admin?action=${action}`, { method: 'POST', body: { kind, ...body } });
    if (data.record) replace(data.record);
    return data;
  };

  return { records, loading, error, reload, run, remove, add, replace };
}

const fmtDate = (iso) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export function isPaid(r) {
  return r.status === 'paid' || r.status === 'confirmed';
}

function toCsv(rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return rows.map((r) => r.map(esc).join(',')).join('\n');
}

export function StatusBadge({ record }) {
  const map = {
    paid: { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2, label: 'Paid' },
    confirmed: { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2, label: 'Confirmed' },
    pending: { cls: 'bg-amber-50 text-amber-800 border-amber-200', icon: Clock, label: 'Payment pending' },
    cancelled: { cls: 'bg-slate-100 text-slate-500 border-slate-200', icon: XCircle, label: 'Cancelled' },
  };
  const s = map[record.status] || map.pending;
  const Icon = s.icon;
  return (
    <div className="flex flex-col items-start gap-1">
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${s.cls}`}>
        <Icon className="w-3 h-3" /> {s.label}
      </span>
      {record.paymentMode === 'simulator' && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-iete-50 text-iete-700 border border-iete-200 text-[10px] font-semibold">
          <FlaskConical className="w-3 h-3" /> Test payment
        </span>
      )}
      {record.paymentMode === 'offline' && (
        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
          Added offline
        </span>
      )}
    </div>
  );
}

function Toolbar({ title, subtitle, search, setSearch, filters, filter, setFilter, onRefresh, loading, onExport, extra }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-2xl text-iete-950">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {extra}
          <button
            onClick={onExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:border-iete-300 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:border-iete-300 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, roll no, email, ID..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-iete-600"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                filter === f.id ? 'bg-iete-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-iete-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Empty({ loading, error, children }) {
  if (error) return <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>;
  if (loading) return <div className="p-10 text-center text-xs text-slate-500">Loading...</div>;
  return <div className="p-10 text-center text-xs text-slate-500 bg-white rounded-2xl border border-slate-200">{children}</div>;
}

function matches(rec, q, fields) {
  if (!q.trim()) return true;
  const hay = fields.map((f) => f(rec)).join(' ').toLowerCase();
  return hay.includes(q.trim().toLowerCase());
}

function useAction(showToast) {
  const [busyId, setBusyId] = useState('');
  const wrap = async (id, fn, okMsg) => {
    setBusyId(id);
    try {
      const out = await fn();
      if (okMsg) showToast(typeof okMsg === 'function' ? okMsg(out) : okMsg);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId('');
    }
  };
  return [busyId, wrap];
}

/** The student portal shows a record to whoever owns its email, so a wrong one has to be fixable. */
function ChangeEmailButton({ id, current, busyId, act, onSave }) {
  const change = () => {
    const next = window.prompt(
      'Email for this record. The student sees it in their portal after signing in with this email.',
      current || ''
    );
    if (next === null || !next.trim() || next.trim().toLowerCase() === String(current || '').toLowerCase()) return;
    act(id, () => onSave(next.trim()), 'Email updated. The student can now see this after signing in with it.');
  };
  return (
    <button
      type="button"
      disabled={busyId === id}
      onClick={change}
      className="text-[11px] font-semibold text-iete-600 hover:underline cursor-pointer"
    >
      Change email
    </button>
  );
}

function PendingActions({ rec, run, remove, busyId, act }) {
  if (rec.status === 'pending') {
    return (
      <div className="flex flex-wrap gap-1.5">
        {rec.razorpayOrderId && (
          <button
            disabled={busyId === rec.id}
            onClick={() => act(rec.id, () => run('recheck', { id: rec.id }), (o) => o.message || 'Status updated from Razorpay.')}
            className="px-2 py-1 rounded-md border border-iete-200 text-[11px] font-semibold text-iete-700 hover:bg-iete-50 cursor-pointer"
          >
            Re-check payment
          </button>
        )}
        <button
          disabled={busyId === rec.id}
          onClick={() => act(rec.id, () => run('update', { id: rec.id, patch: { status: 'cancelled' } }), 'Marked as cancelled.')}
          className="px-2 py-1 rounded-md border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
        >
          Cancel
        </button>
      </div>
    );
  }
  if (rec.status === 'cancelled') {
    return (
      <button
        disabled={busyId === rec.id}
        onClick={() =>
          window.confirm(`Delete ${rec.id}?`) &&
          act(rec.id, async () => {
            await run('delete', { id: rec.id });
            remove(rec.id);
          }, 'Deleted.')
        }
        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-red-200 text-[11px] font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
      >
        <Trash2 className="w-3 h-3" /> Delete
      </button>
    );
  }
  return null;
}

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'paid', label: 'Paid / confirmed' },
  { id: 'pending', label: 'Pending' },
  { id: 'cancelled', label: 'Cancelled' },
];

function statusFilter(filter) {
  return (r) => filter === 'all' || (filter === 'paid' ? isPaid(r) : r.status === filter);
}

/* ---------------------------------------------------------------- Merch orders */

export function OrdersAdmin({ showToast }) {
  const { records, loading, error, reload, run, remove } = useRecords('merch');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('to_collect');
  const [busyId, act] = useAction(showToast);

  const filters = [
    { id: 'to_collect', label: 'To hand over' },
    { id: 'collected', label: 'Collected' },
    ...STATUS_FILTERS,
  ];
  const visible = records.filter(
    (r) =>
      (filter === 'to_collect'
        ? isPaid(r) && r.fulfilment !== 'collected'
        : filter === 'collected'
          ? r.fulfilment === 'collected'
          : statusFilter(filter)(r)) &&
      matches(r, search, [(x) => x.id, (x) => x.customer?.rollNo, (x) => x.customer?.email, (x) => x.lines?.map((l) => l.title).join(' ')])
  );

  const exportCsv = () => {
    const rows = [['Order', 'Date', 'Roll No', 'Email', 'Items', 'Subtotal', 'Discount', 'Total', 'Status', 'Payment ID', 'Pickup', 'Note']];
    records.forEach((r) =>
      rows.push([
        r.id,
        r.createdAt,
        r.customer?.rollNo,
        r.customer?.email,
        r.lines?.map((l) => `${l.qty}x ${l.title} (${l.size}/${l.color})`).join('; '),
        r.subtotal,
        r.discount,
        r.amount,
        r.status + (r.paymentMode === 'simulator' ? ' (test)' : ''),
        r.paymentId,
        r.fulfilment,
        r.adminNote,
      ])
    );
    downloadTextFile('cbit-iete-merch-orders.csv', toCsv(rows), 'text/csv;charset=utf-8');
  };

  return (
    <div className="space-y-5">
      <Toolbar
        title="Merch Orders"
        subtitle="Every bag checkout is saved here. Hand items over at the ECE Block desk and mark them collected."
        {...{ search, setSearch, filters, filter, setFilter, loading }}
        onRefresh={reload}
        onExport={exportCsv}
      />
      {visible.length === 0 ? (
        <Empty loading={loading} error={error}>No orders in this view.</Empty>
      ) : (
        <div className="space-y-3">
          {visible.map((r) => (
            <div key={r.id} className="bg-white rounded-2xl border border-slate-200 p-5 grid md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-3">
                <div className="font-mono-tech font-bold text-sm text-iete-700">{r.id}</div>
                <div className="text-[11px] text-slate-500">{fmtDate(r.createdAt)}</div>
                <div className="text-xs mt-2 font-semibold text-iete-950">{r.customer?.rollNo}</div>
                <div className="text-[11px] text-slate-500 break-all">{r.customer?.email}</div>
                <ChangeEmailButton
                  {...{ id: r.id, current: r.customer?.email, busyId, act }}
                  onSave={(contactEmail) => run('update', { id: r.id, patch: { contactEmail } })}
                />
              </div>
              <div className="md:col-span-4 space-y-1">
                {r.lines?.map((l, i) => (
                  <div key={i} className="text-xs text-slate-700">
                    <span className="font-semibold">{l.qty}×</span> {l.title}{' '}
                    <span className="text-slate-500">({l.size} · {l.color})</span>
                  </div>
                ))}
                {r.promoCode && <div className="text-[11px] text-emerald-700">Promo {r.promoCode}: −{rupees(r.discount)}</div>}
              </div>
              <div className="md:col-span-2">
                <div className="font-display font-extrabold text-lg text-iete-950">{rupees(r.amount)}</div>
                <StatusBadge record={r} />
              </div>
              <div className="md:col-span-3 flex flex-col items-start md:items-end gap-2">
                {isPaid(r) &&
                  (r.fulfilment === 'collected' ? (
                    <button
                      disabled={busyId === r.id}
                      onClick={() => act(r.id, () => run('update', { id: r.id, patch: { fulfilment: 'to_collect' } }), 'Marked as not collected.')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 cursor-pointer"
                      title="Undo"
                    >
                      <PackageCheck className="w-4 h-4" /> Collected
                    </button>
                  ) : (
                    <button
                      disabled={busyId === r.id}
                      onClick={() => act(r.id, () => run('update', { id: r.id, patch: { fulfilment: 'collected' } }), `${r.id} marked collected.`)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-iete-600 hover:bg-iete-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <PackageCheck className="w-3.5 h-3.5" /> Mark collected
                    </button>
                  ))}
                <PendingActions {...{ rec: r, run, remove, busyId, act }} />
                {r.paymentId && <div className="text-[10px] font-mono-tech text-slate-400 break-all">{r.paymentId}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Members */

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

function fmtShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function HqBadge({ record, fromActive }) {
  const state = fromActive ? 'accepted' : record.hqStatus || 'applied';
  if (!fromActive && !isPaid(record)) return <StatusBadge record={record} />;
  if (state === 'accepted') {
    return (
      <div className="flex flex-col items-start gap-1">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold bg-emerald-50 text-emerald-700 border-emerald-200">
          <CheckCircle2 className="w-3 h-3" /> HQ Accepted (Active)
        </span>
        {record.source === 'bulk_import' && (
          <span className="px-2 py-0.5 rounded-full bg-iete-50 text-iete-700 border border-iete-200 text-[10px] font-semibold">
            Bulk imported
          </span>
        )}
      </div>
    );
  }
  if (state === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold bg-red-50 text-red-700 border-red-200">
        <XCircle className="w-3 h-3" /> HQ Rejected
      </span>
    );
  }
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold bg-amber-50 text-amber-800 border-amber-200">
        <Clock className="w-3 h-3" /> Applied · Awaiting HQ
      </span>
      <StatusBadge record={record} />
    </div>
  );
}

export function MembersAdmin({ showToast }) {
  const { siteData } = useSiteData();
  const { records, loading, error, reload, run, remove, add, replace } = useRecords('membership');
  const activeStore = useRecords('active_member');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('applied');
  const [busyId, act] = useAction(showToast);
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);
  const [form, setForm] = useState({
    name: '', rollNo: '', email: '', phone: '', branch: 'ECE', year: '', planId: '', amount: '',
    hqStatus: 'applied', ieteMemberId: '', acceptedAt: '', note: '',
  });
  const [decisionRow, setDecisionRow] = useState(null); // { id, type: 'accept' | 'reject' }
  const [acceptDraft, setAcceptDraft] = useState({ acceptedAt: '', expiresAt: '', ieteMemberId: '' });
  const [rejectReason, setRejectReason] = useState('');
  const [editingCertId, setEditingCertId] = useState('');
  const [certDraft, setCertDraft] = useState({ certificateTitle: '', certificateUrl: '' });
  const [kycOpenId, setKycOpenId] = useState('');
  const [revealAadharId, setRevealAadharId] = useState('');

  const deleteAadhaarPhotos = (r) => {
    const id = r.applicationId || r.id;
    if (!window.confirm(`Permanently delete Aadhaar front & back photos from Google Drive for ${r.customer?.name || id}? (The masked last 4 digits will be kept.)`)) {
      return;
    }
    act(
      id,
      async () => {
        const res = await api('/api/admin?action=delete-aadhaar', {
          method: 'POST',
          body: { id },
        });
        replace(res.record);
      },
      'Aadhaar photos deleted from Google Drive.'
    );
  };

  const reloadAll = useCallback(() => {
    reload();
    activeStore.reload();
  }, [reload, activeStore]);

  const parsedImport = useMemo(() => parseMemberSheet(importText), [importText]);

  const counts = useMemo(() => {
    const applied = records.filter((r) => isPaid(r) && (r.hqStatus || 'applied') === 'applied').length;
    const rejected = records.filter((r) => r.hqStatus === 'rejected').length;
    const active = activeStore.records.length;
    return { applied, rejected, active };
  }, [records, activeStore.records]);

  const memberFilters = [
    { id: 'active', label: `Active Members (${counts.active})` },
    { id: 'applied', label: `Applied · HQ Pending (${counts.applied})` },
    { id: 'rejected', label: `Rejected (${counts.rejected})` },
    { id: 'all', label: 'All applications' },
    { id: 'pending', label: 'Payment pending' },
    { id: 'cancelled', label: 'Cancelled' },
  ];

  const isActiveView = filter === 'active';
  const sourceList = isActiveView ? activeStore.records : records;
  const visible = sourceList.filter((r) => {
    if (!isActiveView) {
      if (filter === 'applied' && !(isPaid(r) && (r.hqStatus || 'applied') === 'applied')) return false;
      if (filter === 'rejected' && r.hqStatus !== 'rejected') return false;
      if ((filter === 'pending' || filter === 'cancelled') && r.status !== filter) return false;
    }
    return matches(r, search, [
      (x) => x.id,
      (x) => x.ieteMemberId,
      (x) => x.customer?.name,
      (x) => x.customer?.rollNo,
      (x) => x.customer?.email,
      (x) => x.planName,
    ]);
  });

  const openAccept = (r) => {
    const today = new Date().toISOString().slice(0, 10);
    setDecisionRow({ id: r.id, type: 'accept' });
    setAcceptDraft({
      acceptedAt: r.acceptedAt ? r.acceptedAt.slice(0, 10) : today,
      expiresAt: r.expiresAt ? r.expiresAt.slice(0, 10) : '',
      ieteMemberId: r.ieteMemberId || '',
    });
  };

  const confirmAccept = (r) => {
    act(
      r.id,
      async () => {
        const res = await api('/api/admin?action=accept-member', {
          method: 'POST',
          body: { id: r.id, ...acceptDraft },
        });
        replace(res.record);
        activeStore.reload();
        setDecisionRow(null);
      },
      `${r.customer?.name || r.id} accepted & added to Active Members dataset!`
    );
  };

  const confirmReject = (r) => {
    act(
      r.id,
      async () => {
        const res = await api('/api/admin?action=reject-member', {
          method: 'POST',
          body: { id: r.id, reason: rejectReason },
        });
        replace(res.record);
        activeStore.reload();
        setDecisionRow(null);
        setRejectReason('');
      },
      `${r.customer?.name || r.id} marked as HQ Rejected.`
    );
  };

  const openCertEditor = (r) => {
    if (editingCertId === r.id) {
      setEditingCertId('');
      return;
    }
    setEditingCertId(r.id);
    setCertDraft({
      certificateTitle: r.certificateTitle || '',
      certificateUrl: r.certificateUrl || '',
    });
  };

  const saveMemberCert = (id) => {
    act(
      id,
      async () => {
        await run('update', { id, patch: certDraft });
        activeStore.reload();
        setEditingCertId('');
      },
      'Member certificate details saved.'
    );
  };

  const submitOffline = (e) => {
    e.preventDefault();
    act('add', async () => {
      const data = await api('/api/admin?action=add-member', { method: 'POST', body: form });
      add(data.record);
      if (form.hqStatus === 'accepted') activeStore.reload();
      setAddOpen(false);
      setForm({
        ...form, name: '', rollNo: '', email: '', phone: '', amount: '', ieteMemberId: '', acceptedAt: '', note: '',
      });
    }, form.hqStatus === 'accepted' ? 'Active member added.' : 'Applicant added to HQ Pending list.');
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
      showToast('No valid rows found (each row needs at least Name and Roll No.).', 'error');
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
        const res = await api('/api/admin?action=import-active-members', {
          method: 'POST',
          body: { rows: chunk },
        });
        totalImported += res.imported || 0;
        totalUpdated += res.updated || 0;
        totalSkipped += res.skipped || 0;
      }
      showToast(`Imported ${totalImported} new active member(s), updated ${totalUpdated}${totalSkipped ? `, skipped ${totalSkipped}` : ''}.`);
      setImportText('');
      setImportOpen(false);
      setFilter('active');
      reloadAll();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setImporting(false);
    }
  };

  const exportCsv = () => {
    if (isActiveView) {
      const rows = [[
        'Application ID', 'IETE HQ ID', 'Activated On', 'Valid Until',
        'Email', 'Name (As per SSC)', 'Official E-mail', 'Roll number',
        "Father's Name (As per SSC)", 'Date of Birth', 'Residential Address',
        'Contact number', 'Year of study', 'Branch', 'Section',
        'Name (As per Aadhaar)', 'Aadhaar (Masked)', 'Plan', 'Source', 'Card Issued',
      ]];
      activeStore.records.forEach((r) =>
        rows.push([
          r.applicationId || r.id, r.ieteMemberId || '', r.acceptedAt || r.activatedAt || '', r.expiresAt || '',
          r.customer?.email || '', r.customer?.sscName || r.customer?.name || '', r.customer?.officialEmail || '',
          r.customer?.rollNo || '', r.customer?.fatherName || '', r.customer?.dob || '', r.customer?.address || '',
          r.customer?.phone || '', r.customer?.year || '', r.customer?.branch || '', r.customer?.section || '',
          r.customer?.aadharName || '', r.customer?.aadharMasked || '', r.planName, r.source || 'hq_accepted',
          r.cardIssued ? 'yes' : 'no',
        ])
      );
      downloadTextFile('cbit-iete-active-members.csv', toCsv(rows), 'text/csv;charset=utf-8');
      return;
    }
    // Exact 15-field Head Office Excel CSV export + private Google Drive links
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
      'Payment Status',
      'Plan',
      'Amount',
      'Applied On',
    ]];
    records.forEach((r) =>
      rows.push([
        r.customer?.email || '',
        r.customer?.sscName || r.customer?.name || '',
        r.customer?.officialEmail || '',
        r.customer?.rollNo || '',
        r.customer?.fatherName || '',
        r.customer?.dob || '',
        r.customer?.address || '',
        r.customer?.phone || '',
        r.customer?.year || '',
        r.customer?.branch || '',
        r.customer?.section || '',
        r.kyc?.passport?.webViewLink || '',
        r.customer?.aadharName || '',
        r.customer?.aadharNumber || r.customer?.aadharMasked || '',
        r.kyc?.aadhaarFront?.webViewLink || '',
        r.kyc?.aadhaarBack?.webViewLink || '',
        r.id,
        r.hqStatus || 'applied',
        r.status + (r.paymentMode === 'simulator' ? ' (test)' : ''),
        r.planName,
        r.amount,
        r.appliedAt || r.createdAt,
      ])
    );
    downloadTextFile('cbit-iete-hq-membership-applications.csv', toCsv(rows), 'text/csv;charset=utf-8');
  };

  return (
    <div className="space-y-5">
      <Toolbar
        title="ISF Memberships"
        subtitle="Track applications awaiting IETE Head Office approval, mark them Accepted or Rejected when the hard copy arrives, and bulk-upload existing 100+ active members via CSV or Excel paste."
        {...{ search, setSearch, filter, setFilter }}
        loading={isActiveView ? activeStore.loading : loading}
        filters={memberFilters}
        onRefresh={reloadAll}
        onExport={exportCsv}
        extra={
          <>
            <button
              type="button"
              onClick={() => {
                setImportOpen((v) => !v);
                setAddOpen(false);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-iete-200 bg-iete-50 hover:bg-iete-100 text-iete-700 text-xs font-semibold cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> Import Active CSV
            </button>
            <button
              type="button"
              onClick={() => {
                setAddOpen((v) => !v);
                setImportOpen(false);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-iete-600 hover:bg-iete-700 text-white text-xs font-semibold cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" /> Add offline member
            </button>
          </>
        }
      />

      {importOpen && (
        <div className="bg-white rounded-2xl border-2 border-iete-600 p-5 space-y-4 shadow-md">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-base text-iete-950">
                Bulk Import Existing Active Members (100+ rows supported)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload a <strong>.csv</strong> file from Excel/Google Sheets, OR copy-paste rows directly from your spreadsheet below. Only <strong>Name</strong> and <strong>Roll No.</strong> are required — duplicates are updated automatically.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => downloadTextFile('iete-active-members-template.csv', MEMBER_CSV_TEMPLATE, 'text/csv;charset=utf-8')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:border-iete-300 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download Template
              </button>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-iete-50 border border-iete-200 text-xs font-semibold text-iete-700 cursor-pointer hover:bg-iete-100">
                <Upload className="w-3.5 h-3.5" /> Choose .csv file
                <input type="file" accept=".csv,text/csv,.tsv,.txt" onChange={handleCsvFile} className="hidden" />
              </label>
            </div>
          </div>

          <textarea
            rows={6}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Paste rows directly from Excel / Google Sheets (with or without headers)...&#10;Example:&#10;name,rollNo,email,phone,branch,year,ieteMemberId,acceptedAt,expiresAt&#10;Sai Charan,160123735042,sai@cbit.ac.in,9876543210,ECE,3rd Year,ISF-2026-001,2026-02-15,2028-02-15"
            className="w-full px-3.5 py-2.5 text-xs font-mono-tech border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
          />

          {parsedImport.rows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-emerald-700">
                  {parsedImport.validCount} valid active member{parsedImport.validCount === 1 ? '' : 's'} ready to import
                  {parsedImport.invalidCount > 0 && (
                    <span className="text-red-600 ml-2">· {parsedImport.invalidCount} row(s) missing Name or Roll No. (will be skipped)</span>
                  )}
                </span>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-56">
                <table className="w-full text-[11px]">
                  <thead className="bg-iete-50 text-left uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="p-2">#</th>
                      <th className="p-2">Name</th>
                      <th className="p-2">Roll No</th>
                      <th className="p-2">Email</th>
                      <th className="p-2">IETE HQ ID</th>
                      <th className="p-2">Accepted</th>
                      <th className="p-2">Expires</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedImport.rows.slice(0, 10).map((row) => (
                      <tr key={row._rowNum} className={row._valid ? '' : 'bg-red-50 text-red-700'}>
                        <td className="p-2 font-mono-tech">{row._rowNum}</td>
                        <td className="p-2 font-semibold">{row.name || 'MISSING'}</td>
                        <td className="p-2 font-mono-tech">{row.rollNo || 'MISSING'}</td>
                        <td className="p-2">{row.email || '—'}</td>
                        <td className="p-2 font-mono-tech">{row.ieteMemberId || '—'}</td>
                        <td className="p-2">{row.acceptedAt || 'Today'}</td>
                        <td className="p-2">{row.expiresAt || 'Auto'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {parsedImport.rows.length > 10 && (
                <p className="text-[11px] text-slate-500">Showing first 10 of {parsedImport.rows.length} rows.</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={importing || parsedImport.validCount === 0}
              onClick={runBulkImport}
              className="px-4 py-2 rounded-lg bg-iete-600 hover:bg-iete-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              {importing ? 'Importing active members...' : `Import ${parsedImport.validCount || ''} Active Members`}
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {addOpen && (
        <form onSubmit={submitOffline} className="bg-white rounded-2xl border border-iete-200 p-5 grid sm:grid-cols-3 gap-3">
          {[
            ['name', 'Full name *'],
            ['rollNo', 'Roll No *'],
            ['email', 'Email'],
            ['phone', 'Phone'],
            ['year', 'Year'],
            ['amount', 'Amount paid (₹)'],
          ].map(([k, ph]) => (
            <input
              key={k}
              required={ph.endsWith('*')}
              placeholder={ph}
              value={form[k]}
              onChange={(e) => setForm({ ...form, [k]: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          ))}
          <select value={form.planId} onChange={(e) => setForm({ ...form, planId: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white">
            <option value="">Plan (optional)</option>
            {siteData.membershipPlans.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select value={form.hqStatus} onChange={(e) => setForm({ ...form, hqStatus: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white">
            <option value="applied">Status: Applied (Awaiting HQ)</option>
            <option value="accepted">Status: Already Accepted (Active)</option>
          </select>
          <input placeholder="IETE HQ Member ID (optional)" value={form.ieteMemberId} onChange={(e) => setForm({ ...form, ieteMemberId: e.target.value })} className="px-3 py-2 text-xs border border-slate-200 rounded-lg" />
          <input placeholder="Note (e.g. paid cash 12 Jan)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="sm:col-span-3 px-3 py-2 text-xs border border-slate-200 rounded-lg" />
          <div className="sm:col-span-3 flex gap-2">
            <button type="submit" disabled={busyId === 'add'} className="px-4 py-2 rounded-lg bg-iete-600 text-white text-xs font-semibold cursor-pointer">Save member</button>
            <button type="button" onClick={() => setAddOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
          </div>
        </form>
      )}

      {visible.length === 0 ? (
        <Empty loading={isActiveView ? activeStore.loading : loading} error={isActiveView ? activeStore.error : error}>
          {isActiveView
            ? 'No active HQ-accepted members yet. Click "Accepted" on an applicant or use "Import Active CSV" to upload your 100+ existing members.'
            : 'No membership applications in this view.'}
        </Empty>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-iete-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="p-3">ID &amp; Dates</th>
                <th className="p-3">Student</th>
                <th className="p-3">Plan</th>
                <th className="p-3">HQ Status</th>
                <th className="p-3">ID card</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((r) => {
                const state = isActiveView ? 'accepted' : r.hqStatus || 'applied';
                const rowId = r.applicationId || r.id;
                return (
                  <React.Fragment key={r.id}>
                    <tr className="align-top">
                      <td className="p-3">
                        <div className="font-mono-tech font-bold text-iete-700">{r.ieteMemberId || r.id}</div>
                        {r.ieteMemberId && <div className="text-[10px] font-mono-tech text-slate-400">App: {rowId}</div>}
                        {state === 'accepted' ? (
                          <div className="text-[11px] text-emerald-700 mt-1 space-y-0.5">
                            <div>Active: {fmtShortDate(r.acceptedAt || r.activatedAt)}</div>
                            <div className="text-slate-500">Expires: {fmtShortDate(r.expiresAt)}</div>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-500 mt-0.5">Applied: {fmtShortDate(r.appliedAt || r.createdAt)}</div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-iete-950">{r.customer?.name}</div>
                        <div className="text-slate-500">{r.customer?.rollNo} · {[r.customer?.branch, r.customer?.year].filter(Boolean).join(' ')}</div>
                        <div className="text-slate-500 break-all">{r.customer?.email} {r.customer?.phone && `· ${r.customer.phone}`}</div>
                        <ChangeEmailButton
                          {...{ id: rowId, current: r.customer?.email, busyId, act }}
                          onSave={(contactEmail) =>
                            run('update', { id: rowId, patch: { contactEmail } }).then(() => activeStore.reload())
                          }
                        />
                        {(r.customer?.wing || r.customer?.tshirtSize) && (
                          <div className="text-[11px] text-slate-400">{r.customer?.wing} {r.customer?.tshirtSize && `· Tee ${r.customer.tshirtSize}`}</div>
                        )}
                        {r.rejectionReason && <div className="text-[11px] text-red-600 mt-1">Rejected reason: {r.rejectionReason}</div>}
                        {r.certificateUrl && <div className="text-[11px] text-emerald-700 mt-0.5">Custom certificate PDF linked</div>}
                        {r.adminNote && <div className="text-[11px] text-iete-700 mt-1">Note: {r.adminNote}</div>}
                      </td>
                      <td className="p-3">
                        <div className="text-slate-700">{r.planName}</div>
                        <div className="font-bold text-iete-950">{r.amount ? rupees(r.amount) : '—'}</div>
                      </td>
                      <td className="p-3"><HqBadge record={r} fromActive={isActiveView} /></td>
                      <td className="p-3">
                        {isPaid(r) && !isActiveView && (
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(r.cardIssued)}
                              disabled={busyId === rowId}
                              onChange={(e) => act(rowId, () => run('update', { id: rowId, patch: { cardIssued: e.target.checked } }).then(() => activeStore.reload()))}
                              className="accent-iete-600"
                            />
                            Issued
                          </label>
                        )}
                        {isActiveView && (
                          <span className="text-[11px] text-slate-600">{r.cardIssued ? 'Issued' : 'Pending'}</span>
                        )}
                      </td>
                      <td className="p-3 space-y-1.5">
                        {isPaid(r) && !isActiveView && (
                          <div className="flex flex-wrap gap-1.5">
                            {state !== 'accepted' && (
                              <button
                                type="button"
                                disabled={busyId === rowId}
                                onClick={() => openAccept(r)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <Check className="w-3 h-3" /> Accepted
                              </button>
                            )}
                            {state !== 'rejected' && (
                              <button
                                type="button"
                                disabled={busyId === rowId}
                                onClick={() => {
                                  setDecisionRow({ id: rowId, type: 'reject' });
                                  setRejectReason(r.rejectionReason || '');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 bg-white hover:bg-red-50 text-red-600 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <X className="w-3 h-3" /> Rejected
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openCertEditor(r)}
                              className="px-2 py-1 rounded-md border border-slate-200 text-[11px] font-semibold text-slate-700 hover:border-iete-300 cursor-pointer whitespace-nowrap"
                            >
                              {editingCertId === rowId ? 'Close cert' : 'Certificate'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setKycOpenId(kycOpenId === rowId ? '' : rowId)}
                              className="px-2 py-1 rounded-md border border-iete-200 bg-iete-50 text-[11px] font-semibold text-iete-700 hover:bg-iete-100 cursor-pointer whitespace-nowrap"
                            >
                              {kycOpenId === rowId ? 'Hide KYC' : 'KYC / Photos'}
                            </button>
                          </div>
                        )}
                        {isActiveView && (
                          <button
                            type="button"
                            disabled={busyId === rowId}
                            onClick={() => {
                              setDecisionRow({ id: rowId, type: 'reject' });
                              setRejectReason('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 bg-white hover:bg-red-50 text-red-600 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <X className="w-3 h-3" /> Mark Rejected
                          </button>
                        )}
                        {!isActiveView && <PendingActions {...{ rec: r, run, remove, busyId, act }} />}
                      </td>
                    </tr>

                    {!isActiveView && decisionRow?.id === rowId && decisionRow.type === 'accept' && (
                      <tr className="bg-emerald-50/60">
                        <td colSpan={6} className="p-4">
                          <div className="text-[11px] font-semibold text-emerald-800 mb-2">
                            Confirm IETE Head Office acceptance for {r.customer?.name} — this saves them into the Active Members dataset with the activation date.
                          </div>
                          <div className="grid sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-1">Activation / Accepted Date</label>
                              <input
                                type="date"
                                value={acceptDraft.acceptedAt}
                                onChange={(e) => setAcceptDraft({ ...acceptDraft, acceptedAt: e.target.value })}
                                className="w-full px-3 py-1.5 text-xs border border-emerald-200 rounded-lg bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-1">Expiry Date (blank = auto from plan)</label>
                              <input
                                type="date"
                                value={acceptDraft.expiresAt}
                                onChange={(e) => setAcceptDraft({ ...acceptDraft, expiresAt: e.target.value })}
                                className="w-full px-3 py-1.5 text-xs border border-emerald-200 rounded-lg bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-1">Official IETE HQ Member ID (optional)</label>
                              <input
                                type="text"
                                placeholder="e.g. ISF-2026-104"
                                value={acceptDraft.ieteMemberId}
                                onChange={(e) => setAcceptDraft({ ...acceptDraft, ieteMemberId: e.target.value })}
                                className="w-full px-3 py-1.5 text-xs border border-emerald-200 rounded-lg bg-white"
                              />
                            </div>
                          </div>
                          <div className="flex gap-2 mt-3">
                            <button
                              type="button"
                              disabled={busyId === rowId}
                              onClick={() => confirmAccept(r)}
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              Confirm &amp; Activate
                            </button>
                            <button
                              type="button"
                              onClick={() => setDecisionRow(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}

                    {decisionRow?.id === rowId && decisionRow.type === 'reject' && (
                      <tr className="bg-red-50/60">
                        <td colSpan={6} className="p-4">
                          <div className="text-[11px] font-semibold text-red-700 mb-2">
                            Mark {r.customer?.name} as Rejected by IETE Head Office (will remove from Active Members if previously accepted).
                          </div>
                          <input
                            type="text"
                            placeholder="Optional reason shown to student (e.g. Incomplete form / mismatch in ID card)"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            className="w-full max-w-lg px-3 py-1.5 text-xs border border-red-200 rounded-lg bg-white"
                          />
                          <div className="flex gap-2 mt-3">
                            <button
                              type="button"
                              disabled={busyId === rowId}
                              onClick={() => confirmReject(r)}
                              className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              Confirm Reject
                            </button>
                            <button
                              type="button"
                              onClick={() => setDecisionRow(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}

                    {!isActiveView && kycOpenId === rowId && (
                      <tr className="bg-slate-50/80">
                        <td colSpan={6} className="p-4 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-bold text-iete-950">
                              Full Application &amp; Private KYC Photos — {r.customer?.sscName || r.customer?.name} ({r.customer?.rollNo})
                            </div>
                            {(r.kyc?.aadhaarFront?.fileId || r.kyc?.aadhaarBack?.fileId || r.customer?.aadharNumber) && (
                              <button
                                type="button"
                                disabled={busyId === rowId}
                                onClick={() => deleteAadhaarPhotos(r)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 bg-white hover:bg-red-50 text-red-600 text-[11px] font-semibold cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" /> Delete Aadhaar Photos &amp; Number
                              </button>
                            )}
                          </div>

                          <div className="grid sm:grid-cols-3 gap-3 text-[11px]">
                            <div><span className="text-slate-500">SSC Name:</span> <strong className="text-iete-950">{r.customer?.sscName || r.customer?.name || '—'}</strong></div>
                            <div><span className="text-slate-500">Father&apos;s Name:</span> <strong className="text-iete-950">{r.customer?.fatherName || '—'}</strong></div>
                            <div><span className="text-slate-500">DOB:</span> <strong className="text-iete-950">{r.customer?.dob || '—'}</strong></div>
                            <div><span className="text-slate-500">Personal Email:</span> <strong className="text-iete-950 break-all">{r.customer?.email || '—'}</strong></div>
                            <div><span className="text-slate-500">Official Email:</span> <strong className="text-iete-950 break-all">{r.customer?.officialEmail || '—'}</strong></div>
                            <div><span className="text-slate-500">Contact No.:</span> <strong className="text-iete-950">{r.customer?.phone || '—'}</strong></div>
                            <div><span className="text-slate-500">Year / Branch / Sec:</span> <strong className="text-iete-950">{[r.customer?.year, r.customer?.branch, r.customer?.section && `Sec ${r.customer.section}`].filter(Boolean).join(' · ') || '—'}</strong></div>
                            <div><span className="text-slate-500">Name (Aadhaar):</span> <strong className="text-iete-950">{r.customer?.aadharName || '—'}</strong></div>
                            <div>
                              <span className="text-slate-500">Aadhaar No.:</span>{' '}
                              <strong className="font-mono-tech text-iete-950">
                                {revealAadharId === rowId
                                  ? (r.customer?.aadharNumber || r.customer?.aadharMasked || '—')
                                  : (r.customer?.aadharMasked || '—')}
                              </strong>
                              {r.customer?.aadharNumber && (
                                <button
                                  type="button"
                                  onClick={() => setRevealAadharId(revealAadharId === rowId ? '' : rowId)}
                                  className="ml-2 text-iete-600 underline cursor-pointer"
                                >
                                  {revealAadharId === rowId ? 'Hide' : 'Show'}
                                </button>
                              )}
                            </div>
                            <div className="sm:col-span-3"><span className="text-slate-500">Residential Address:</span> <strong className="text-iete-950">{r.customer?.address || '—'}</strong></div>
                          </div>

                          <div className="grid sm:grid-cols-3 gap-3">
                            {[
                              ['passport', 'Passport Size Photo'],
                              ['aadhaarFront', 'Aadhaar — Front'],
                              ['aadhaarBack', 'Aadhaar — Back'],
                            ].map(([slot, label]) => {
                              const meta = r.kyc?.[slot];
                              return (
                                <div key={slot} className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-2">
                                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-iete-950">
                                    <span>{label}</span>
                                    {meta?.webViewLink && (
                                      <a
                                        href={meta.webViewLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-iete-600 hover:underline font-medium"
                                      >
                                        Open in Drive ↗
                                      </a>
                                    )}
                                  </div>
                                  {meta?.fileId ? (
                                    <img
                                      src={`/api/admin?action=kyc-file&id=${encodeURIComponent(rowId)}&slot=${slot}`}
                                      alt={label}
                                      className="w-full h-36 object-cover rounded-lg border border-slate-100 bg-slate-50"
                                    />
                                  ) : (
                                    <div className="w-full h-24 rounded-lg border border-dashed border-slate-200 flex items-center justify-center text-[11px] text-slate-400">
                                      {slot !== 'passport' && r.aadhaarPurgedAt ? 'Deleted after review' : 'No photo uploaded'}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    )}

                    {!isActiveView && editingCertId === rowId && (
                      <tr className="bg-iete-50/50">
                        <td colSpan={6} className="p-4">
                          <div className="grid sm:grid-cols-2 gap-3">
                            <input
                              type="text"
                              placeholder="Custom title (default: Certificate of Membership)"
                              value={certDraft.certificateTitle}
                              onChange={(e) => setCertDraft({ ...certDraft, certificateTitle: e.target.value })}
                              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                            />
                            <input
                              type="url"
                              placeholder="Official certificate PDF / Drive link (optional)"
                              value={certDraft.certificateUrl}
                              onChange={(e) => setCertDraft({ ...certDraft, certificateUrl: e.target.value })}
                              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                            />
                          </div>
                          <div className="flex gap-2 mt-3">
                            <button
                              type="button"
                              disabled={busyId === rowId}
                              onClick={() => saveMemberCert(rowId)}
                              className="px-3.5 py-1.5 rounded-lg bg-iete-600 hover:bg-iete-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              Save certificate
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCertId('')}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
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
    </div>
  );
}

/* ---------------------------------------------------------------- Fest registrations */

export function RegistrationsAdmin({ showToast }) {
  const { siteData } = useSiteData();
  const { records, loading, error, reload, run, remove } = useRecords('fest');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('paid');
  const [eventId, setEventId] = useState('all');
  const [busyId, act] = useAction(showToast);
  const [editingPassId, setEditingPassId] = useState('');
  const [passDraft, setPassDraft] = useState({
    slot: '',
    whatsappLink: '',
    specialNotes: '',
    certificateIssued: false,
    certificateTitle: '',
    certificateUrl: '',
  });

  const openPassEditor = (r) => {
    if (editingPassId === r.id) {
      setEditingPassId('');
      return;
    }
    setEditingPassId(r.id);
    setPassDraft({
      slot: r.slot || '',
      whatsappLink: r.whatsappLink || '',
      specialNotes: r.specialNotes || '',
      certificateIssued: Boolean(r.certificateIssued),
      certificateTitle: r.certificateTitle || '',
      certificateUrl: r.certificateUrl || '',
    });
  };

  const savePassDetails = (id) => {
    act(
      id,
      async () => {
        await run('update', { id, patch: passDraft });
        setEditingPassId('');
      },
      'Pass details saved — student will see them in their portal.'
    );
  };

  const events = useMemo(() => {
    const names = new Map(siteData.festEvents.map((e) => [e.id, e.name]));
    records.forEach((r) => names.set(r.eventId, r.eventName));
    return [...names.entries()];
  }, [siteData.festEvents, records]);

  const visible = records.filter(
    (r) =>
      statusFilter(filter)(r) &&
      (eventId === 'all' || r.eventId === eventId) &&
      matches(r, search, [(x) => x.id, (x) => x.teamName, (x) => x.leader?.name, (x) => x.leader?.rollNo, (x) => x.leader?.email, (x) => x.college])
  );

  const exportCsv = () => {
    const rows = [['Pass', 'Registered', 'Event', 'Team', 'College', 'Track', 'Leader', 'Roll No', 'Email', 'Phone', 'Teammates', 'ISF member', 'ISF ID', 'Waiver verified', 'Slot', 'Fee', 'Status', 'Payment ID', 'Checked in']];
    visible.forEach((r) =>
      rows.push([
        r.id, r.createdAt, r.eventName, r.teamName, r.college, r.track, r.leader?.name, r.leader?.rollNo, r.leader?.email, r.leader?.phone,
        (r.teammates || []).join('; '), r.isIsfMember ? 'yes' : 'no', r.isfMemberId, r.waiverVerified === null ? '' : r.waiverVerified ? 'yes' : 'NO',
        r.slot || '', r.amount, r.status + (r.paymentMode === 'simulator' ? ' (test)' : ''), r.paymentId, r.checkedIn ? 'yes' : 'no',
      ])
    );
    downloadTextFile('cbit-iete-fest-registrations.csv', toCsv(rows), 'text/csv;charset=utf-8');
  };

  const confirmed = visible.filter(isPaid);

  return (
    <div className="space-y-5">
      <Toolbar
        title="Fest Registrations"
        subtitle={`${confirmed.length} confirmed team${confirmed.length === 1 ? '' : 's'} in this view · ${confirmed.filter((r) => r.checkedIn).length} checked in.`}
        {...{ search, setSearch, filter, setFilter, loading }}
        filters={STATUS_FILTERS}
        onRefresh={reload}
        onExport={exportCsv}
        extra={
          <select value={eventId} onChange={(e) => setEventId(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white max-w-[220px]">
            <option value="all">All events</option>
            {events.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        }
      />

      {visible.length === 0 ? (
        <Empty loading={loading} error={error}>No registrations in this view.</Empty>
      ) : (
        <div className="space-y-3">
          {visible.map((r) => (
            <div key={r.id} className="bg-white rounded-2xl border border-slate-200 p-5 grid md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-3">
                <div className="font-mono-tech font-bold text-sm text-iete-700">{r.id}</div>
                <div className="text-[11px] text-slate-500">{fmtDate(r.createdAt)}</div>
                <div className="text-xs font-semibold text-iete-950 mt-2">{r.eventName}</div>
                {r.track && <div className="text-[11px] text-slate-500">{r.track}</div>}
              </div>
              <div className="md:col-span-4 text-xs space-y-0.5">
                <div className="font-semibold text-iete-950">{r.teamName} <span className="font-normal text-slate-500">· {r.college}</span></div>
                <div className="text-slate-700">Leader: {r.leader?.name} ({r.leader?.rollNo})</div>
                <div className="text-slate-500 break-all">{r.leader?.email} · {r.leader?.phone}</div>
                <ChangeEmailButton
                  {...{ id: r.id, current: r.leader?.email, busyId, act }}
                  onSave={(contactEmail) => run('update', { id: r.id, patch: { contactEmail } })}
                />
                {r.teammates?.length > 0 && <div className="text-slate-500">Team: {r.teammates.join(', ')}</div>}
                {r.slot && <div className="text-iete-700 font-semibold mt-1">Slot: {r.slot}</div>}
                {r.whatsappLink && <div className="text-emerald-700 font-medium">Custom WhatsApp link set</div>}
                {r.specialNotes && <div className="text-slate-600 mt-0.5">Portal note: {r.specialNotes}</div>}
                {(r.certificateIssued || r.certificateUrl || r.checkedIn) && (
                  <div className="text-emerald-700 font-medium mt-0.5">
                    Certificate ready{r.certificateTitle ? `: ${r.certificateTitle}` : ''}
                  </div>
                )}
              </div>
              <div className="md:col-span-3 space-y-1.5">
                <div className="font-display font-extrabold text-lg text-iete-950">{r.amount === 0 ? 'Free' : rupees(r.amount)}</div>
                <StatusBadge record={r} />
                {r.isIsfMember &&
                  (r.waiverVerified ? (
                    <div className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5" /> ISF waiver · {r.isfMemberId} found
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1 text-[11px] text-amber-800 font-semibold" title="This ISF ID / Roll No is not in the Members list. Check their ID card at the desk.">
                      <ShieldAlert className="w-3.5 h-3.5" /> ISF waiver · {r.isfMemberId} not on members list
                    </div>
                  ))}
              </div>
              <div className="md:col-span-2 flex flex-col items-start md:items-end gap-2">
                {isPaid(r) && (
                  <>
                    <button
                      disabled={busyId === r.id}
                      onClick={() => act(r.id, () => run('update', { id: r.id, patch: { checkedIn: !r.checkedIn } }))}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        r.checkedIn ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-iete-600 hover:bg-iete-700 text-white'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5" /> {r.checkedIn ? 'Checked in' : 'Check in'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openPassEditor(r)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:border-iete-300 cursor-pointer"
                    >
                      {editingPassId === r.id ? 'Close pass details' : 'Slot & pass details'}
                    </button>
                  </>
                )}
                <PendingActions {...{ rec: r, run, remove, busyId, act }} />
              </div>
              {editingPassId === r.id && (
                <div className="md:col-span-12 pt-3 border-t border-slate-100 grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Allotted Slot / Lab (overrides event default)</label>
                    <input
                      type="text"
                      placeholder="e.g. Slot B · 11:30 AM – 01:00 PM · Lab 204"
                      value={passDraft.slot}
                      onChange={(e) => setPassDraft({ ...passDraft, slot: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Custom WhatsApp Group Link (optional)</label>
                    <input
                      type="url"
                      placeholder="https://chat.whatsapp.com/..."
                      value={passDraft.whatsappLink}
                      onChange={(e) => setPassDraft({ ...passDraft, whatsappLink: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Specialized details for this student / team (shown in Student Portal)</label>
                    <textarea
                      rows={2}
                      placeholder="e.g. Assigned bench #4, problem statement pack B, report to coordinator Priya."
                      value={passDraft.specialNotes}
                      onChange={(e) => setPassDraft({ ...passDraft, specialNotes: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2 pt-2 border-t border-slate-100 grid sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2 flex items-center gap-2">
                      <input
                        id={`cert-issue-${r.id}`}
                        type="checkbox"
                        checked={Boolean(passDraft.certificateIssued)}
                        onChange={(e) => setPassDraft({ ...passDraft, certificateIssued: e.target.checked })}
                        className="accent-iete-600"
                      />
                      <label htmlFor={`cert-issue-${r.id}`} className="text-xs font-semibold text-slate-700 cursor-pointer">
                        Issue event certificate now (also auto-issued when marked Checked In)
                      </label>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Certificate Title (optional)</label>
                      <input
                        type="text"
                        placeholder="e.g. Certificate of Merit · 1st Place"
                        value={passDraft.certificateTitle}
                        onChange={(e) => setPassDraft({ ...passDraft, certificateTitle: e.target.value })}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Official Certificate PDF / Drive Link (optional)</label>
                      <input
                        type="url"
                        placeholder="https://drive.google.com/..."
                        value={passDraft.certificateUrl}
                        onChange={(e) => setPassDraft({ ...passDraft, certificateUrl: e.target.value })}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2 flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => savePassDetails(r.id)}
                      className="px-4 py-1.5 rounded-lg bg-iete-600 hover:bg-iete-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Save pass details
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingPassId('')}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Inbox */

export function InboxAdmin({ showToast }) {
  const { applyServerChange } = useSiteData();
  const messages = useRecords('message');
  const profiles = useRecords('profile');
  const [view, setView] = useState('messages');
  const [busyId, act] = useAction(showToast);

  const isRequest = (m) => m.category === 'seat' || m.category === 'join';
  const chats = messages.records.filter((m) => !isRequest(m));
  const requests = messages.records.filter(isRequest);
  const newCount = (list) => {
    const n = list.filter((m) => m.status === 'new').length;
    return n ? ` (${n} new)` : '';
  };
  const visibleMessages = view === 'requests' ? requests : chats;
  const pendingProfiles = profiles.records.filter((p) => p.status === 'pending').length;

  const exportRequests = () => {
    const rows = [['Received', 'Type', 'Event / wing', 'Name', 'Roll No', 'Email', 'Message', 'Status']];
    requests.forEach((m) =>
      rows.push([m.createdAt, m.topic, m.personName, m.senderName, m.rollNo, m.senderContact, m.message, m.status])
    );
    downloadTextFile('cbit-iete-seat-and-join-requests.csv', toCsv(rows), 'text/csv;charset=utf-8');
  };

  const approve = (p) =>
    act(p.id, async () => {
      const data = await api('/api/admin?action=approve-profile', { method: 'POST', body: { id: p.id } });
      profiles.replace(data.record);
      applyServerChange(
        (content) => ({ ...content, directory: [data.person, ...content.directory.filter((x) => x.id !== data.person.id)] }),
        data.updatedAt
      );
    }, `${p.name} is now listed on the Chat with a Student page.`);

  const del = (store, rec) =>
    window.confirm('Delete this permanently?') &&
    act(rec.id, async () => {
      await store.run('delete', { id: rec.id });
      store.remove(rec.id);
    }, 'Deleted.');

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-2xl text-iete-950">Inbox</h2>
          <p className="text-xs text-slate-500 mt-1">
            Messages from the Chat page, seat reservations and wing join requests, and requests to be listed in the directory.
          </p>
        </div>
        <div className="flex gap-2">
          {view === 'requests' && requests.length > 0 && (
            <button
              onClick={exportRequests}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          )}
          <button
            onClick={() => {
              messages.reload();
              profiles.reload();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      <div className="flex gap-1.5">
        {[
          ['messages', `Messages${newCount(chats)}`],
          ['requests', `Seats & join requests${newCount(requests)}`],
          ['profiles', `Profile requests${pendingProfiles ? ` (${pendingProfiles})` : ''}`],
        ].map(([id, label]) => (
          <button
            key={id}
            onClick={() => setView(id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
              view === id ? 'bg-iete-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {view !== 'profiles' &&
        (visibleMessages.length === 0 ? (
          <Empty loading={messages.loading} error={messages.error}>
            {view === 'requests' ? 'No seat or join requests yet.' : 'No messages yet.'}
          </Empty>
        ) : (
          <div className="space-y-3">
            {visibleMessages.map((m) => (
              <div key={m.id} className={`bg-white rounded-2xl border p-5 ${m.status === 'new' ? 'border-iete-300' : 'border-slate-200 opacity-80'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="text-xs">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-iete-600" />
                      <span className="font-semibold text-iete-950">{m.senderName}</span>
                      <span className="text-slate-400">→</span>
                      <span className="font-semibold text-iete-700">{m.personName}</span>
                      {m.status === 'new' && <span className="px-1.5 py-0.5 rounded bg-iete-600 text-white text-[10px] font-bold">NEW</span>}
                    </div>
                    <div className="text-slate-500 mt-1 break-all">Reply to: {m.senderContact} · {fmtDate(m.createdAt)}</div>
                    {m.rollNo && <div className="text-slate-500">Roll No: {m.rollNo}</div>}
                    {m.topic && <div className="text-slate-500">Topic: {m.topic}</div>}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      disabled={busyId === m.id}
                      onClick={() => act(m.id, () => messages.run('update', { id: m.id, patch: { status: m.status === 'new' ? 'handled' : 'new' } }))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-iete-50 cursor-pointer"
                    >
                      <Check className="w-3 h-3" /> {m.status === 'new' ? 'Mark handled' : 'Mark new'}
                    </button>
                    <button onClick={() => del(messages, m)} className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-red-600 cursor-pointer" aria-label="Delete message">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-3 text-sm text-slate-700 whitespace-pre-wrap">{m.message}</p>
              </div>
            ))}
          </div>
        ))}

      {view === 'profiles' &&
        (profiles.records.length === 0 ? (
          <Empty loading={profiles.loading} error={profiles.error}>No profile requests yet.</Empty>
        ) : (
          <div className="space-y-3">
            {profiles.records.map((p) => (
              <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="text-xs space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-iete-950">{p.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-iete-50 text-iete-700 text-[10px] font-semibold">{p.roleType}</span>
                    <span className="text-slate-500">{p.batch}</span>
                  </div>
                  <div className="text-slate-700">{p.title} · {p.wing}</div>
                  <div className="text-slate-500">Topics: {p.topics}</div>
                  <p className="text-slate-600">{p.bio}</p>
                  <div className="text-slate-500 break-all">
                    {p.linkedin && <a href={p.linkedin} target="_blank" rel="noreferrer" className="text-iete-600 underline mr-3">LinkedIn</a>}
                    {p.instagram && <a href={p.instagram} target="_blank" rel="noreferrer" className="text-iete-600 underline">Instagram</a>}
                  </div>
                  <div className="text-[11px] text-slate-400">{fmtDate(p.createdAt)}</div>
                </div>
                <div className="flex flex-wrap gap-1.5 shrink-0">
                  {p.status === 'approved' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 className="w-4 h-4" /> Listed</span>
                  ) : (
                    <>
                      <button
                        disabled={busyId === p.id}
                        onClick={() => approve(p)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-iete-600 hover:bg-iete-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" /> Approve &amp; list
                      </button>
                      {p.status !== 'rejected' && (
                        <button
                          disabled={busyId === p.id}
                          onClick={() => act(p.id, () => profiles.run('update', { id: p.id, patch: { status: 'rejected' } }), 'Request declined.')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Decline
                        </button>
                      )}
                    </>
                  )}
                  <button onClick={() => del(profiles, p)} className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-red-600 cursor-pointer" aria-label="Delete request">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ))}
    </div>
  );
}
