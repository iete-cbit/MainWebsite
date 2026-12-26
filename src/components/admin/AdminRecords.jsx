import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  RefreshCw,
  Download,
  CheckCircle2,
  Clock,
  CreditCard,
  XCircle,
  FlaskConical,
  Mail,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  UserPlus,
  Check,
  X,
  UserCheck,
  PackageCheck,
  Undo2,
  Upload,
  ScanLine,
  ArrowLeft,
  MessageCircle,
} from 'lucide-react';
import { api } from '../../utils/api';
import { downloadTextFile } from '../../utils/cmsExport';
import { useSiteData } from '../../context/SiteDataContext';
import { getDhyuthiFestEvents } from '../../utils/dhyuthi';
import QrCheckInScanner from './QrCheckInScanner';
import { Actions, Badge, BulkBar, Button, Field, FileButton, FormActions, PageHeader, SearchBar, Tabs, Tick } from './AdminUI';
import { DeleteTicked, useDelete } from './DeleteRecords';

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

function StatusBadge({ record }) {
  const map = {
    paid: { tone: 'ok', icon: CheckCircle2, label: 'Paid' },
    confirmed: { tone: 'ok', icon: CheckCircle2, label: 'Confirmed' },
    pending: { tone: 'wait', icon: Clock, label: 'Payment pending' },
    cancelled: { icon: XCircle, label: 'Cancelled' },
  };
  const st = map[record.status] || map.pending;
  return (
    <>
      <Badge tone={st.tone} icon={st.icon}>{st.label}</Badge>
      {record.paymentMode === 'simulator' && <Badge tone="info" icon={FlaskConical}>Test payment</Badge>}
      {record.paymentMode === 'offline' && <Badge>Added offline</Badge>}
    </>
  );
}

/** Top of every record screen: title and buttons, then tabs, then search. */
function Toolbar({
  title, text, search, setSearch, searchHint, filters, filter, setFilter, onRefresh, loading, onExport, actions, extraFilter,
}) {
  return (
    <>
      <PageHeader title={title} text={text}>
        <Button icon={RefreshCw} spin={loading} onClick={onRefresh}>Refresh</Button>
        <Button icon={Download} onClick={onExport}>Export CSV</Button>
        {actions}
      </PageHeader>
      <Tabs items={filters} value={filter} onChange={setFilter} label={`Filter ${title}`} />
      <SearchBar value={search} onChange={setSearch} placeholder={searchHint}>{extraFilter}</SearchBar>
    </>
  );
}

function Empty({ loading, error, children }) {
  if (error) return <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>;
  return <div className="adm-list adm-empty">{loading ? 'Loading...' : children}</div>;
}

/** Same columns on every record screen; only the buttons column is wider for members. */
function RecordTable({ heads, wideActions, children }) {
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <colgroup>
          <col className="adm-col-id" />
          <col />
          <col className="adm-col-status" />
          <col className={`adm-col-actions ${wideActions ? 'adm-col-actions--wide' : ''}`} />
        </colgroup>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h} scope="col">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** Opens under a record, across the full width of the table. */
function PanelRow({ title, tone, children }) {
  return (
    <tr className="adm-panel-row">
      <td colSpan={4}>
        <div className={`adm-panel ${tone ? `adm-panel--${tone}` : ''}`}>
          <h3>{title}</h3>
          {children}
        </div>
      </td>
    </tr>
  );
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
    <Button size="sm" icon={Mail} disabled={busyId === id} onClick={change}>Change email</Button>
  );
}

function PendingActions({ rec, run, busyId, act }) {
  if (rec.status !== 'pending') return null;
  return (
    <>
      {rec.razorpayOrderId && (
        <Button
          size="sm"
          icon={CreditCard}
          disabled={busyId === rec.id}
          title="Ask Razorpay if this was paid"
          onClick={() => act(rec.id, () => run('recheck', { id: rec.id }), (o) => o.message || 'Status updated from Razorpay.')}
        >
          Re-check
        </Button>
      )}
      <Button
        size="sm"
        variant="danger"
        icon={X}
        disabled={busyId === rec.id}
        title="Cancel this unpaid checkout"
        onClick={() => act(rec.id, () => run('update', { id: rec.id, patch: { status: 'cancelled' } }), 'Marked as cancelled.')}
      >
        Cancel
      </Button>
    </>
  );
}

/** Ticking and deleting orders or registrations. `what` is deleted, for the question. */
function useDeleteRecords({ run, reload, showToast, what }) {
  const [picked, setPicked] = useState(() => new Set());
  const del = useDelete({
    remove: (ids) => run('delete', { ids }),
    note: (rows) =>
      `${what}${rows.some((r) => r.pending) ? ' If a payment is still pending and gets paid later, it will not show up here.' : ''} Payments stay in Razorpay and are not refunded.`,
    showToast,
    onDone: () => {
      setPicked(new Set());
      reload();
    },
  });
  return { picked, setPicked, ...del };
}

/** The bar above orders or registrations. rows: what is shown now, [{ id, name, pending }] */
function DeleteBar({ rows, del }) {
  return (
    <>
      <BulkBar rows={rows} picked={del.picked} setPicked={del.setPicked} hint="Tick rows to delete them">
        <DeleteTicked rows={rows.filter((r) => del.picked.has(r.id))} onAsk={del.ask} />
      </BulkBar>
      {del.dialog}
    </>
  );
}

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'paid', label: 'Paid' },
  { id: 'pending', label: 'Payment pending' },
  { id: 'cancelled', label: 'Cancelled' },
];

function statusFilter(filter) {
  return (r) => filter === 'all' || (filter === 'paid' ? isPaid(r) : r.status === filter);
}

/* ---------------------------------------------------------------- Merch orders */

export function OrdersAdmin({ showToast }) {
  const { records, loading, error, reload, run } = useRecords('merch');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('to_collect');
  const [busyId, act] = useAction(showToast);
  const del = useDeleteRecords({ run, reload, showToast, what: 'The order disappears here and from the student portal.' });
  const nameOf = (r) => r.printDetails?.name || r.customer?.name || r.ebMember?.name || r.customer?.rollNo;
  const toDelete = (r) => ({ id: r.id, name: `${r.id} (${nameOf(r) || 'no name'})`, pending: r.status === 'pending' });

  const inFilter = (id) => (r) =>
    id === 'to_collect'
      ? isPaid(r) && r.fulfilment !== 'collected'
      : id === 'collected'
        ? r.fulfilment === 'collected'
        : statusFilter(id)(r);
  const filters = [
    { id: 'to_collect', label: 'To hand over' },
    { id: 'collected', label: 'Collected' },
    ...STATUS_FILTERS,
  ].map((t) => ({ ...t, count: records.filter(inFilter(t.id)).length }));
  const visible = records.filter(
    (r) =>
      inFilter(filter)(r) &&
      matches(r, search, [
        (x) => x.id,
        (x) => x.printDetails?.name,
        (x) => x.printDetails?.rollNo,
        (x) => x.customer?.name,
        (x) => x.customer?.rollNo,
        (x) => x.customer?.email,
        (x) => x.ebMember?.role,
        (x) => x.lines?.map((l) => l.title).join(' '),
      ])
  );

  const exportCsv = () => {
    const rows = [['Order', 'Date', 'Print Name', 'Print Roll No', 'EB Post', 'Email', 'Items', 'Subtotal', 'Discount', 'Total', 'Status', 'Payment ID', 'Pickup', 'Note']];
    records.forEach((r) =>
      rows.push([
        r.id,
        r.createdAt,
        r.printDetails?.name || r.customer?.name || r.ebMember?.name || '',
        r.printDetails?.rollNo || r.customer?.rollNo || r.ebMember?.rollNo || '',
        r.ebMember?.role || '',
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
    <>
      <Toolbar
        title="Merch orders"
        text="Every merch checkout is saved here. Hand items over at the ECE Block desk, then mark them collected."
        searchHint="Search by order ID, print name, roll number, email or item"
        {...{ search, setSearch, filters, filter, setFilter, loading }}
        onRefresh={reload}
        onExport={exportCsv}
      />
      {visible.length > 0 && <DeleteBar rows={visible.map(toDelete)} del={del} />}
      {visible.length === 0 ? (
        <Empty loading={loading} error={error}>No orders in this view.</Empty>
      ) : (
        <RecordTable heads={['Order', 'Student and items', 'Payment', 'Actions']}>
          {visible.map((r) => {
            const collected = r.fulfilment === 'collected';
            const busy = busyId === r.id;
            return (
              <tr key={r.id} className="adm-row">
                <td>
                  <Tick id={r.id} picked={del.picked} setPicked={del.setPicked} />
                  <div className="adm-id">{r.id}</div>
                  <div className="adm-muted">{fmtDate(r.createdAt)}</div>
                </td>
                <td>
                  <strong>{nameOf(r)}</strong>
                  <div>
                    Print Roll No: <strong>{r.printDetails?.rollNo || r.customer?.rollNo}</strong>
                    {r.ebMember?.role ? ` · ${r.ebMember.role}` : ''}
                  </div>
                  <div>{r.customer?.email}</div>
                  {r.lines?.map((l, i) => (
                    <div key={i}>
                      <strong>{l.qty} × {l.title}</strong> ({l.size} · {l.color})
                    </div>
                  ))}
                  {Number(r.memberDiscount) > 0 && (
                    <div className="adm-ok">
                      Member discount{r.appliedPlanName ? ` (${r.appliedPlanName})` : ''}: −{rupees(r.memberDiscount)}
                    </div>
                  )}
                </td>
                <td>
                  <div className="adm-amount">{rupees(r.amount)}</div>
                  <div className="adm-badges">
                    <StatusBadge record={r} />
                    {collected && <Badge tone="ok" icon={PackageCheck}>Collected</Badge>}
                  </div>
                  {r.paymentId && <div className="adm-muted mt-1">{r.paymentId}</div>}
                </td>
                <td>
                  <Actions stack>
                    {isPaid(r) &&
                      (collected ? (
                        <Button
                          size="sm"
                          icon={Undo2}
                          disabled={busy}
                          onClick={() => act(r.id, () => run('update', { id: r.id, patch: { fulfilment: 'to_collect' } }), 'Marked as not collected.')}
                        >
                          Undo collected
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="primary"
                          icon={PackageCheck}
                          disabled={busy}
                          onClick={() => act(r.id, () => run('update', { id: r.id, patch: { fulfilment: 'collected' } }), `${r.id} marked collected.`)}
                        >
                          Mark collected
                        </Button>
                      ))}
                    <PendingActions {...{ rec: r, run, busyId, act }} />
                    <ChangeEmailButton
                      {...{ id: r.id, current: r.customer?.email, busyId, act }}
                      onSave={(contactEmail) => run('update', { id: r.id, patch: { contactEmail } })}
                    />
                    <Button size="sm" variant="danger" icon={Trash2} disabled={busy} onClick={() => del.ask([toDelete(r)])} aria-label={`Delete ${r.id}`}>Delete</Button>
                  </Actions>
                </td>
              </tr>
            );
          })}
        </RecordTable>
      )}
    </>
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
      <>
        <Badge tone="ok" icon={CheckCircle2}>HQ accepted</Badge>
        {record.source === 'bulk_import' && <Badge tone="info">Bulk imported</Badge>}
      </>
    );
  }
  if (state === 'rejected') return <Badge tone="bad" icon={XCircle}>HQ rejected</Badge>;
  return (
    <>
      <Badge tone="wait" icon={Clock}>Awaiting HQ</Badge>
      <StatusBadge record={record} />
    </>
  );
}

export function MembersAdmin({ showToast }) {
  const { siteData, updateSection } = useSiteData();
  const applicationsOpen = siteData.aboutConfig?.membershipOpen !== false;
  const toggleApplications = () => {
    const next = !applicationsOpen;
    updateSection('aboutConfig', (prev) => ({
      ...prev,
      membershipOpen: next,
    }));
    showToast(
      next
        ? 'Membership applications are now open. Students can apply on /membership.'
        : 'Membership applications have been stopped.'
    );
  };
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

  const inFilter = (id) => (r) => {
    if (id === 'applied') return isPaid(r) && (r.hqStatus || 'applied') === 'applied';
    if (id === 'rejected') return r.hqStatus === 'rejected';
    if (id === 'pending' || id === 'cancelled') return r.status === id;
    return true;
  };
  const memberFilters = [
    { id: 'active', label: 'Active members', count: activeStore.records.length },
    ...[
      { id: 'applied', label: 'Awaiting HQ' },
      { id: 'rejected', label: 'Rejected' },
      { id: 'all', label: 'All' },
      { id: 'pending', label: 'Payment pending' },
      { id: 'cancelled', label: 'Cancelled' },
    ].map((t) => ({ ...t, count: records.filter(inFilter(t.id)).length })),
  ];

  const isActiveView = filter === 'active';
  const sourceList = isActiveView ? activeStore.records : records;
  const visible = sourceList.filter((r) => {
    if (!isActiveView && !inFilter(filter)(r)) return false;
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

  const setMember = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });

  return (
    <>
      <Toolbar
        title="ISF members"
        text="Accept or reject applications once IETE Head Office replies. Accepted students move to Active members."
        searchHint="Search by name, roll number, email or ID"
        {...{ search, setSearch, filter, setFilter }}
        loading={isActiveView ? activeStore.loading : loading}
        filters={memberFilters}
        onRefresh={reloadAll}
        onExport={exportCsv}
        actions={
          <>
            <Button
              icon={Upload}
              aria-expanded={importOpen}
              onClick={() => {
                setImportOpen((v) => !v);
                setAddOpen(false);
              }}
            >
              Import CSV
            </Button>
            <Button
              variant="primary"
              icon={UserPlus}
              aria-expanded={addOpen}
              onClick={() => {
                setAddOpen((v) => !v);
                setImportOpen(false);
              }}
            >
              Add member
            </Button>
          </>
        }
      />

      <div className="adm-card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '0.9rem', color: '#05053a' }}>Membership applications</strong>
            {applicationsOpen ? (
              <Badge tone="ok" icon={CheckCircle2}>Receiving applications</Badge>
            ) : (
              <Badge tone="bad" icon={XCircle}>Applications stopped</Badge>
            )}
          </div>
          <p className="adm-head-text" style={{ margin: 0 }}>
            {applicationsOpen
              ? 'Students can submit new IETE-ISF membership applications and upload KYC photos on /membership.'
              : 'New applications and KYC photo uploads are paused until you resume receiving applications.'}
          </p>
        </div>
        <Button
          variant={applicationsOpen ? 'danger' : 'success'}
          icon={applicationsOpen ? XCircle : CheckCircle2}
          onClick={toggleApplications}
        >
          {applicationsOpen ? 'Stop applications' : 'Receive applications'}
        </Button>
      </div>

      {importOpen && (
        <div className="adm-card adm-card--edit">
          <div className="adm-card-head">
            <h3>Import active members</h3>
            <Button size="icon" icon={X} aria-label="Close" title="Close" onClick={() => setImportOpen(false)} />
          </div>
          <p className="adm-head-text">
            Choose a <strong>.csv</strong> file from Excel or Google Sheets, or paste the rows below. Only{' '}
            <strong>Name</strong> and <strong>Roll No.</strong> are required. Lists of 100+ members are fine.
          </p>
          <Field
            label="Rows from your spreadsheet"
            rows={6}
            value={importText}
            onChange={setImportText}
            placeholder={'name,rollNo,email,phone,branch,year,ieteMemberId,acceptedAt,expiresAt\nSai Charan,160123735042,sai@cbit.ac.in,9876543210,ECE,3rd Year,ISF-2026-001,2026-02-15,2028-02-15'}
          />

          {parsedImport.rows.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold">
                <span className="adm-ok">
                  {parsedImport.validCount} member{parsedImport.validCount === 1 ? '' : 's'} ready to import
                </span>
                {parsedImport.invalidCount > 0 && (
                  <span className="adm-bad"> · {parsedImport.invalidCount} row(s) missing Name or Roll No. (will be skipped)</span>
                )}
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-56">
                <table className="w-full text-[11px]">
                  <thead className="bg-iete-50 text-left text-slate-500">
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
                <p className="adm-muted">Showing first 10 of {parsedImport.rows.length} rows.</p>
              )}
            </div>
          )}

          <FormActions>
            <Button
              icon={Download}
              onClick={() => downloadTextFile('iete-active-members-template.csv', MEMBER_CSV_TEMPLATE, 'text/csv;charset=utf-8')}
            >
              Download template
            </Button>
            <FileButton icon={Upload} accept=".csv,text/csv,.tsv,.txt" onChange={handleCsvFile}>
              Choose .csv file
            </FileButton>
            <Button variant="primary" disabled={importing || parsedImport.validCount === 0} onClick={runBulkImport}>
              {importing ? 'Importing...' : `Import ${parsedImport.validCount || ''} members`}
            </Button>
          </FormActions>
        </div>
      )}

      {addOpen && (
        <form onSubmit={submitOffline} className="adm-card adm-card--edit">
          <div className="adm-card-head">
            <h3>Add a member who paid offline</h3>
            <Button size="icon" icon={X} aria-label="Close" title="Close" onClick={() => setAddOpen(false)} />
          </div>
          <div className="adm-fields adm-fields--3">
            <Field label="Full name" required {...setMember('name')} />
            <Field label="Roll No" required {...setMember('rollNo')} />
            <Field label="Year" placeholder="e.g. 2nd Year" {...setMember('year')} />
            <Field
              label="Branch"
              options={siteData.formOptions.branches.map((b) => [b.value, b.label])}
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
              label="Status"
              options={[['applied', 'Awaiting HQ'], ['accepted', 'Already accepted (active)']]}
              {...setMember('hqStatus')}
            />
            <Field label="IETE HQ member ID" placeholder="Optional" {...setMember('ieteMemberId')} />
            <Field label="Note" wide placeholder="e.g. paid cash 12 Jan" {...setMember('note')} />
          </div>
          <FormActions onCancel={() => setAddOpen(false)}>
            <Button type="submit" variant="primary" disabled={busyId === 'add'}>Save member</Button>
          </FormActions>
        </form>
      )}

      {visible.length === 0 ? (
        <Empty loading={isActiveView ? activeStore.loading : loading} error={isActiveView ? activeStore.error : error}>
          {isActiveView
            ? 'No active members yet. Accept an applicant, or use Import CSV to add your existing members.'
            : 'No membership applications in this view.'}
        </Empty>
      ) : (
        <RecordTable heads={['Application', 'Student', 'Plan and status', 'Actions']} wideActions>
          {visible.map((r) => {
            const state = isActiveView ? 'accepted' : r.hqStatus || 'applied';
            const rowId = r.applicationId || r.id;
            const busy = busyId === rowId;
            const paidApplicant = isPaid(r) && !isActiveView;
            const c = r.customer || {};
            return (
              <React.Fragment key={r.id}>
                <tr className="adm-row">
                  <td>
                    <div className="adm-id">{r.ieteMemberId || r.id}</div>
                    {r.ieteMemberId && <div className="adm-muted">App: {rowId}</div>}
                    {state === 'accepted' ? (
                      <div className="adm-muted">
                        <div>Active: {fmtShortDate(r.acceptedAt || r.activatedAt)}</div>
                        <div>Expires: {fmtShortDate(r.expiresAt)}</div>
                      </div>
                    ) : (
                      <div className="adm-muted">Applied: {fmtShortDate(r.appliedAt || r.createdAt)}</div>
                    )}
                  </td>
                  <td>
                    <strong>{c.name}</strong>
                    <div>{[c.rollNo, [c.branch, c.year].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</div>
                    {c.email && <div>{c.email}</div>}
                    {c.phone && <div>{c.phone}</div>}
                    {(c.wing || c.tshirtSize) && (
                      <div className="adm-muted">{[c.wing, c.tshirtSize && `Tee ${c.tshirtSize}`].filter(Boolean).join(' · ')}</div>
                    )}
                    {r.rejectionReason && <div className="adm-bad">Reason: {r.rejectionReason}</div>}
                    {r.certificateUrl && <div className="adm-ok">Custom certificate linked</div>}
                    {r.adminNote && <div>Note: {r.adminNote}</div>}
                  </td>
                  <td>
                    <div>{r.planName}</div>
                    {r.amount > 0 && <div className="adm-amount">{rupees(r.amount)}</div>}
                    <div className="adm-badges">
                      <HqBadge record={r} fromActive={isActiveView} />
                      {isActiveView && <Badge>{r.cardIssued ? 'ID card issued' : 'ID card pending'}</Badge>}
                    </div>
                    {paidApplicant && (
                      <label className="adm-check mt-2">
                        <input
                          type="checkbox"
                          checked={Boolean(r.cardIssued)}
                          disabled={busy}
                          onChange={(e) => act(rowId, () => run('update', { id: rowId, patch: { cardIssued: e.target.checked } }).then(() => activeStore.reload()))}
                        />
                        ID card issued
                      </label>
                    )}
                  </td>
                  <td>
                    <Actions>
                      {paidApplicant && state !== 'accepted' && (
                        <Button size="sm" variant="success" icon={Check} disabled={busy} onClick={() => openAccept(r)}>
                          Accept
                        </Button>
                      )}
                      {(isActiveView || (paidApplicant && state !== 'rejected')) && (
                        <Button
                          size="sm"
                          variant="danger"
                          icon={X}
                          disabled={busy}
                          onClick={() => {
                            setDecisionRow({ id: rowId, type: 'reject' });
                            setRejectReason(isActiveView ? '' : r.rejectionReason || '');
                          }}
                        >
                          Reject
                        </Button>
                      )}
                      {paidApplicant && (
                        <>
                          <Button
                            size="sm"
                            aria-expanded={kycOpenId === rowId}
                            onClick={() => setKycOpenId(kycOpenId === rowId ? '' : rowId)}
                          >
                            Form &amp; photos
                          </Button>
                          <Button size="sm" aria-expanded={editingCertId === rowId} onClick={() => openCertEditor(r)}>
                            Certificate
                          </Button>
                        </>
                      )}
                      {!isActiveView && <PendingActions {...{ rec: r, run, busyId, act }} />}
                      <ChangeEmailButton
                        {...{ id: rowId, current: c.email, busyId, act }}
                        onSave={(contactEmail) =>
                          run('update', { id: rowId, patch: { contactEmail } }).then(() => activeStore.reload())
                        }
                      />
                    </Actions>
                  </td>
                </tr>

                {!isActiveView && decisionRow?.id === rowId && decisionRow.type === 'accept' && (
                  <PanelRow tone="ok" title={`Accept ${c.name}? They will be added to Active members.`}>
                    <div className="adm-fields adm-fields--3">
                      <Field
                        label="Accepted on"
                        type="date"
                        value={acceptDraft.acceptedAt}
                        onChange={(v) => setAcceptDraft({ ...acceptDraft, acceptedAt: v })}
                      />
                      <Field
                        label="Expires on (blank = from plan)"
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
                    <FormActions onCancel={() => setDecisionRow(null)}>
                      <Button variant="success" icon={Check} disabled={busy} onClick={() => confirmAccept(r)}>
                        Confirm accept
                      </Button>
                    </FormActions>
                  </PanelRow>
                )}

                {decisionRow?.id === rowId && decisionRow.type === 'reject' && (
                  <PanelRow
                    tone="bad"
                    title={`Mark ${c.name} as rejected by Head Office? They will be removed from Active members.`}
                  >
                    <Field
                      label="Reason shown to the student (optional)"
                      placeholder="e.g. Incomplete form or mismatch in ID card"
                      value={rejectReason}
                      onChange={setRejectReason}
                    />
                    <FormActions onCancel={() => setDecisionRow(null)}>
                      <Button variant="danger-solid" icon={X} disabled={busy} onClick={() => confirmReject(r)}>
                        Confirm reject
                      </Button>
                    </FormActions>
                  </PanelRow>
                )}

                {!isActiveView && kycOpenId === rowId && (
                  <PanelRow title="Application form and private photos">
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
                        <strong>
                          {(revealAadharId === rowId && c.aadharNumber) || c.aadharMasked || '—'}
                        </strong>
                        {c.aadharNumber && (
                          <button
                            type="button"
                            onClick={() => setRevealAadharId(revealAadharId === rowId ? '' : rowId)}
                            className="adm-link ml-2"
                          >
                            {revealAadharId === rowId ? 'Hide' : 'Show'}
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
                        const meta = r.kyc?.[slot];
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
                                src={`/api/admin?action=kyc-file&id=${encodeURIComponent(rowId)}&slot=${slot}`}
                                alt={label}
                                className="w-full h-36 object-cover rounded-lg border border-slate-200 bg-white"
                              />
                            ) : (
                              <div className="w-full h-36 rounded-lg border border-dashed border-slate-200 bg-white flex items-center justify-center adm-muted">
                                {slot !== 'passport' && r.aadhaarPurgedAt ? 'Deleted after review' : 'No photo uploaded'}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <FormActions onCancel={() => setKycOpenId('')} cancelLabel="Close">
                      {(r.kyc?.aadhaarFront?.fileId || r.kyc?.aadhaarBack?.fileId || c.aadharNumber) && (
                        <Button variant="danger" icon={Trash2} disabled={busy} onClick={() => deleteAadhaarPhotos(r)}>
                          Delete Aadhaar details
                        </Button>
                      )}
                    </FormActions>
                  </PanelRow>
                )}

                {!isActiveView && editingCertId === rowId && (
                  <PanelRow title="Membership certificate">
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
                    <FormActions onCancel={() => setEditingCertId('')}>
                      <Button variant="primary" disabled={busy} onClick={() => saveMemberCert(rowId)}>
                        Save certificate
                      </Button>
                    </FormActions>
                  </PanelRow>
                )}
              </React.Fragment>
            );
          })}
        </RecordTable>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- Fest registrations */

export function RegistrationsAdmin({ showToast, lockedEvent = null }) {
  const { siteData } = useSiteData();
  const { records, loading, error, reload, run, replace } = useRecords('fest');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState(lockedEvent && !lockedEvent.hasPayments ? 'all' : 'paid');
  const [eventId, setEventId] = useState('all');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [busyId, act] = useAction(showToast);
  const del = useDeleteRecords({ run, reload, showToast, what: 'The registration and its entry pass stop working.' });
  const toDelete = (r) => ({ id: r.id, name: `${r.teamName || r.leader?.name || r.id} (${r.eventName || r.id})`, pending: r.status === 'pending' });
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

  // Keep regular event registrations (source === 'seat') strictly inside Events -> View registrations
  const baseRecords = useMemo(
    () =>
      lockedEvent
        ? records.filter((r) => r.eventId === lockedEvent.id)
        : records.filter((r) => r.source !== 'seat'),
    [records, lockedEvent]
  );

  const events = useMemo(() => {
    const names = new Map(getDhyuthiFestEvents(siteData).map((e) => [e.id, e.name]));
    baseRecords.forEach((r) => names.set(r.eventId, r.eventName));
    return [...names.entries()];
  }, [siteData.dhyuthiEvents, baseRecords]);

  const ofEvent = lockedEvent
    ? baseRecords
    : baseRecords.filter((r) => eventId === 'all' || r.eventId === eventId);

  // Free regular events shouldn't show irrelevant Paid / Payment pending / Cancelled tabs
  const showPaymentFilters =
    !lockedEvent ||
    Boolean(lockedEvent.hasPayments) ||
    ofEvent.some((r) => Number(r.amount) > 0 || r.status === 'pending' || r.status === 'cancelled');

  const checkInTabFilter = (id) => (r) => {
    if (id === 'checked_in') return isPaid(r) && Boolean(r.checkedIn);
    if (id === 'not_checked_in') return isPaid(r) && !r.checkedIn;
    return true;
  };
  const activeTabMatcher = showPaymentFilters ? statusFilter : checkInTabFilter;
  const activeFilter = showPaymentFilters
    ? (['all', 'paid', 'pending', 'cancelled'].includes(filter) ? filter : 'all')
    : (['all', 'not_checked_in', 'checked_in'].includes(filter) ? filter : 'all');

  const filters = showPaymentFilters
    ? STATUS_FILTERS.map((t) => ({ ...t, count: ofEvent.filter(statusFilter(t.id)).length }))
    : [
        { id: 'all', label: 'All' },
        { id: 'not_checked_in', label: 'Not checked in' },
        { id: 'checked_in', label: 'Checked in' },
      ].map((t) => ({ ...t, count: ofEvent.filter(checkInTabFilter(t.id)).length }));

  const visible = ofEvent.filter(
    (r) =>
      activeTabMatcher(activeFilter)(r) &&
      matches(r, search, [(x) => x.id, (x) => x.teamName, (x) => x.leader?.name, (x) => x.leader?.rollNo, (x) => x.leader?.email, (x) => x.college])
  );

  const exportCsv = () => {
    const rows = [['Pass', 'Registered', 'Event', 'Team', 'College', 'Track', 'Leader', 'Roll No', 'Email', 'Phone', 'Teammates', 'Custom Fields', 'ISF member', 'ISF ID', 'Waiver verified', 'Slot', 'Fee', 'Status', 'Payment ID', 'Checked in']];
    visible.forEach((r) =>
      rows.push([
        r.id, r.createdAt, r.eventName, r.teamName, r.college, r.track, r.leader?.name, r.leader?.rollNo, r.leader?.email, r.leader?.phone,
        (r.teammates || []).join('; '),
        (r.customAnswers || []).map((a) => `${a.label}: ${a.value}`).join(' | '),
        r.isIsfMember ? 'yes' : 'no', r.isfMemberId, r.waiverVerified === null ? '' : r.waiverVerified ? 'yes' : 'NO',
        r.slot || '', r.amount, r.status + (r.paymentMode === 'simulator' ? ' (test)' : ''), r.paymentId, r.checkedIn ? 'yes' : 'no',
      ])
    );
    const filename = lockedEvent
      ? `cbit-iete-${String(lockedEvent.slug || lockedEvent.id).replace(/[^a-z0-9-]+/gi, '-')}-registrations.csv`
      : 'cbit-iete-fest-registrations.csv';
    downloadTextFile(filename, toCsv(rows), 'text/csv;charset=utf-8');
  };

  const confirmed = ofEvent.filter(isPaid);
  const scanTargetId = lockedEvent?.id || (eventId !== 'all' ? eventId : '');
  const scanTargetLabel = lockedEvent?.name || (eventId !== 'all' ? (events.find(([id]) => id === eventId)?.[1] || '') : '');
  const regOpen = lockedEvent ? lockedEvent.registrationOpen !== false : true;

  const setPass = (key) => ({ value: passDraft[key], onChange: (v) => setPassDraft({ ...passDraft, [key]: v }) });

  return (
    <>
      <Toolbar
        title={lockedEvent ? lockedEvent.name : 'Fest registrations'}
        text={
          lockedEvent
            ? `${confirmed.length} confirmed registration${confirmed.length === 1 ? '' : 's'} · ${confirmed.filter((r) => r.checkedIn).length} checked in · ${regOpen ? 'Accepting registrations' : 'Registrations stopped'}.`
            : `${confirmed.length} confirmed team${confirmed.length === 1 ? '' : 's'} in this view · ${confirmed.filter((r) => r.checkedIn).length} checked in.`
        }
        searchHint="Search by name, team, roll number, email or pass ID"
        {...{ search, setSearch, loading, filters }}
        filter={activeFilter}
        setFilter={setFilter}
        onRefresh={reload}
        onExport={exportCsv}
        actions={
          <>
            {lockedEvent && (
              <>
                <Button icon={ArrowLeft} onClick={lockedEvent.onBack}>Back to Events</Button>
                <Button
                  variant={regOpen ? 'danger' : 'success'}
                  icon={regOpen ? XCircle : CheckCircle2}
                  onClick={lockedEvent.onToggleOpen}
                >
                  {regOpen ? 'Stop registrations' : 'Accept registrations'}
                </Button>
              </>
            )}
            <Button
              variant={scannerOpen ? 'secondary' : 'primary'}
              icon={ScanLine}
              aria-expanded={scannerOpen}
              onClick={() => setScannerOpen((v) => !v)}
            >
              {scannerOpen ? 'Hide scanner' : 'Scan QR'}
            </Button>
          </>
        }
        extraFilter={
          lockedEvent ? undefined : (
            <select className="adm-input" value={eventId} onChange={(e) => setEventId(e.target.value)} aria-label="Event">
              <option value="all">All events</option>
              {events.map(([id, name]) => (
                <option key={id} value={id}>{name}</option>
              ))}
            </select>
          )
        }
      />

      {scannerOpen && (
        <QrCheckInScanner
          expectedEventId={scanTargetId}
          eventLabel={scanTargetLabel}
          onCheckedIn={(rec) => replace(rec)}
          onClose={() => setScannerOpen(false)}
        />
      )}

      {visible.length > 0 && <DeleteBar rows={visible.map(toDelete)} del={del} />}
      {visible.length === 0 ? (
        <Empty loading={loading} error={error}>
          {lockedEvent ? 'No registrations in this view.' : 'No registrations in this view.'}
        </Empty>
      ) : (
        <RecordTable heads={['Pass', lockedEvent ? 'Participant / Team' : 'Team', showPaymentFilters ? 'Fee and status' : 'Status', 'Actions']}>
          {visible.map((r) => {
            const busy = busyId === r.id;
            const isSeat = r.source === 'seat';
            return (
              <React.Fragment key={r.id}>
                <tr className="adm-row">
                  <td>
                    <Tick id={r.id} picked={del.picked} setPicked={del.setPicked} />
                    <div className="adm-id">{r.id}</div>
                    <div className="adm-muted">{fmtDate(r.createdAt)}</div>
                    <strong>{r.eventName}</strong>
                    {r.track && <div className="adm-muted">{r.track}</div>}
                  </td>
                  <td>
                    <strong>{r.teamName}</strong>{!isSeat && r.college && ` · ${r.college}`}
                    <div>{isSeat ? 'Participant' : 'Leader'}: {r.leader?.name} ({r.leader?.rollNo})</div>
                    <div>{[r.leader?.email, r.leader?.phone].filter(Boolean).join(' · ')}</div>
                    {r.teammates?.length > 0 && <div>Team: {r.teammates.join(', ')}</div>}
                    {r.customAnswers?.length > 0 && (
                      <div className="mt-1 space-y-0.5">
                        {r.customAnswers.map((a) => (
                          <div key={a.id || a.label} className="adm-muted">
                            <strong>{a.label}:</strong> {a.value}
                          </div>
                        ))}
                      </div>
                    )}
                    {r.slot && <div>Slot: <strong>{r.slot}</strong></div>}
                    {r.whatsappLink && <div className="adm-ok">Custom WhatsApp link set</div>}
                    {r.specialNotes && <div>Portal note: {r.specialNotes}</div>}
                  </td>
                  <td>
                    <div className="adm-amount">{r.amount === 0 ? 'Free' : rupees(r.amount)}</div>
                    <div className="adm-badges">
                      <StatusBadge record={r} />
                      {r.checkedIn && <Badge tone="ok" icon={UserCheck}>Checked in</Badge>}
                      {(r.certificateIssued || r.certificateUrl || r.checkedIn) && (
                        <Badge tone="info" icon={Check}>Certificate ready</Badge>
                      )}
                      {r.isIsfMember && (
                        <Badge tone={r.waiverVerified ? 'ok' : 'wait'} icon={r.waiverVerified ? ShieldCheck : ShieldAlert}>
                          {r.waiverVerified ? 'ISF member' : 'ISF ID not found'}
                        </Badge>
                      )}
                    </div>
                    {r.isIsfMember && <div className="adm-muted mt-1">{r.isfMemberId}</div>}
                    {r.isIsfMember && !r.waiverVerified && (
                      <div className="adm-muted">Not on the members list. Check their ID card at the desk.</div>
                    )}
                  </td>
                  <td>
                    <Actions stack>
                      {isPaid(r) && (
                        <>
                          <Button
                            size="sm"
                            variant={r.checkedIn ? 'secondary' : 'primary'}
                            icon={r.checkedIn ? Undo2 : UserCheck}
                            disabled={busy}
                            onClick={() => act(r.id, () => run('update', { id: r.id, patch: { checkedIn: !r.checkedIn } }))}
                          >
                            {r.checkedIn ? 'Undo check-in' : 'Check in'}
                          </Button>
                          <Button size="sm" aria-expanded={editingPassId === r.id} onClick={() => openPassEditor(r)}>
                            Slot &amp; pass
                          </Button>
                        </>
                      )}
                      <PendingActions {...{ rec: r, run, busyId, act }} />
                      <ChangeEmailButton
                        {...{ id: r.id, current: r.leader?.email, busyId, act }}
                        onSave={(contactEmail) => run('update', { id: r.id, patch: { contactEmail } })}
                      />
                      <Button size="sm" variant="danger" icon={Trash2} disabled={busy} onClick={() => del.ask([toDelete(r)])} aria-label={`Delete ${r.id}`}>Delete</Button>
                    </Actions>
                  </td>
                </tr>
                {editingPassId === r.id && (
                  <PanelRow title={`Slot, pass and certificate for ${r.teamName}`}>
                    <div className="adm-fields">
                      <Field label="Slot or lab (replaces the event default)" placeholder="e.g. Slot B · 11:30 AM · Lab 204" {...setPass('slot')} />
                      <Field label="WhatsApp group link (optional)" type="url" placeholder="https://chat.whatsapp.com/..." {...setPass('whatsappLink')} />
                      <Field
                        label="Note shown in the student portal"
                        wide
                        rows={2}
                        placeholder="e.g. Bench 4, problem statement pack B."
                        {...setPass('specialNotes')}
                      />
                      <Field label="Certificate title (optional)" placeholder="e.g. Certificate of Merit · 1st Place" {...setPass('certificateTitle')} />
                      <Field label="Certificate PDF or Drive link (optional)" type="url" placeholder="https://drive.google.com/..." {...setPass('certificateUrl')} />
                      <label className="adm-check adm-wide">
                        <input
                          type="checkbox"
                          checked={Boolean(passDraft.certificateIssued)}
                          onChange={(e) => setPassDraft({ ...passDraft, certificateIssued: e.target.checked })}
                        />
                        Issue the event certificate now (also issued automatically at check-in)
                      </label>
                    </div>
                    <FormActions onCancel={() => setEditingPassId('')}>
                      <Button variant="primary" disabled={busy} onClick={() => savePassDetails(r.id)}>
                        Save pass details
                      </Button>
                    </FormActions>
                  </PanelRow>
                )}
              </React.Fragment>
            );
          })}
        </RecordTable>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- Inbox */

export function InboxAdmin({ showToast, setPlace }) {
  const { applyServerChange } = useSiteData();
  const messages = useRecords('message');
  const profiles = useRecords('profile');
  const [view, setView] = useState('requests');
  const [busyId, act] = useAction(showToast);

  const isRequest = (m) => m.category === 'seat' || m.category === 'join';
  const chats = messages.records.filter((m) => !isRequest(m));
  const requests = messages.records.filter(isRequest);
  const newCount = (list) => list.filter((m) => m.status === 'new').length || undefined;
  const visibleMessages = view === 'requests' ? requests : chats;
  const pendingProfiles = profiles.records.filter((p) => p.status === 'pending').length || undefined;

  const exportRequests = () => {
    const rows = [
      ['Received', 'Type', 'Event / wing', 'Project Title', 'Name', 'Roll No', 'College', 'Email', 'Teammates', 'Links', 'Attachments', 'Message', 'Status'],
    ];
    requests.forEach((m) =>
      rows.push([
        m.createdAt,
        m.topic,
        m.personName,
        m.projectTitle || '',
        m.senderName,
        m.rollNo,
        m.college || '',
        m.senderContact,
        m.teamMembers || '',
        (m.links || []).map((l) => `${l.label || l.url}: ${l.url}`).join(' | '),
        (m.attachments || []).map((a) => a.fileName).join(' | '),
        m.message,
        m.status,
      ])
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
      const { sent } = await api('/api/chat?action=admin-invite', { method: 'POST', body: { personId: data.person.id, how: 'email' } }).catch(() => ({}));
      return sent;
    }, (sent) => `${p.name} is now listed. ${sent ? 'They got an invitation to chat by email.' : 'Send them an invitation under Chats.'}`);

  const del = (store, rec) =>
    window.confirm('Delete this permanently?') &&
    act(rec.id, async () => {
      await store.run('delete', { id: rec.id });
      store.remove(rec.id);
    }, 'Deleted.');

  return (
    <>
      <PageHeader title="Inbox" text="Seat and join requests, and people asking to be listed on the Chat with a Student page.">
        <Button
          icon={RefreshCw}
          spin={messages.loading || profiles.loading}
          onClick={() => {
            messages.reload();
            profiles.reload();
          }}
        >
          Refresh
        </Button>
        {view === 'requests' && (
          <Button icon={Download} disabled={requests.length === 0} onClick={exportRequests}>Export CSV</Button>
        )}
      </PageHeader>
      <Tabs
        label="Inbox sections"
        value={view}
        onChange={setView}
        items={[
          { id: 'requests', label: 'Seats & join requests', count: newCount(requests) },
          { id: 'profiles', label: 'Profile requests', count: pendingProfiles },
          // From before private chats
          ...(chats.length ? [{ id: 'messages', label: 'Older messages', count: newCount(chats) }] : []),
        ]}
      />

      {view !== 'profiles' &&
        (visibleMessages.length === 0 ? (
          <Empty loading={messages.loading} error={messages.error}>
            {view === 'requests' ? 'No seat or join requests yet.' : 'No messages yet.'}
          </Empty>
        ) : (
          <div className="adm-list">
            {visibleMessages.map((m) => {
              const isNew = m.status === 'new';
              return (
                <div key={m.id} className="adm-item is-top">
                  <div className="adm-item-body">
                    <div>
                      <h3>
                        {m.projectTitle || m.senderName}{' '}
                        {m.category === 'join' && (
                          <Badge tone={m.pitchMode === 'pitch' ? 'paid' : 'neutral'}>
                            {m.pitchMode === 'pitch' ? 'Project Pitch' : 'Wing Join'}
                          </Badge>
                        )}{' '}
                        {isNew && <Badge tone="new">New</Badge>}
                      </h3>
                      <div>
                        {m.projectTitle ? `By: ${m.senderName} · ` : ''}
                        To: {m.personName}{m.topic && ` · ${m.topic}`}
                      </div>
                      <div>
                        Reply to: {m.senderContact}
                        {m.rollNo && ` · Roll No ${m.rollNo}`}
                        {m.college && ` · ${m.college}`} · {fmtDate(m.createdAt)}
                      </div>
                      {m.teamMembers && (
                        <div className="mt-1 text-xs text-slate-600">
                          <strong>Team:</strong> {m.teamMembers}
                        </div>
                      )}
                      <p className="mt-2 text-sm text-slate-700 whitespace-pre-wrap">{m.message}</p>

                      {Array.isArray(m.links) && m.links.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginTop: '0.65rem' }}>
                          {m.links.map((lnk, idx) => (
                            <a
                              key={idx}
                              href={lnk.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                padding: '0.26rem 0.65rem',
                                borderRadius: '999px',
                                backgroundColor: '#eef1ff',
                                border: '1px solid #c7d2fe',
                                color: '#0304d2',
                                fontSize: '0.72rem',
                                fontWeight: 600,
                                textDecoration: 'none',
                              }}
                            >
                              {lnk.label || lnk.url} ↗
                            </a>
                          ))}
                        </div>
                      )}

                      {Array.isArray(m.attachments) && m.attachments.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginTop: '0.5rem' }}>
                          {m.attachments.map((att) => (
                            <a
                              key={att.fileId}
                              href={`/api/admin?action=pitch-file&id=${encodeURIComponent(m.id)}&fileId=${encodeURIComponent(att.fileId)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                padding: '0.26rem 0.65rem',
                                borderRadius: '999px',
                                backgroundColor: '#f8fafc',
                                border: '1px solid #cbd5e1',
                                color: '#0f172a',
                                fontSize: '0.72rem',
                                fontWeight: 600,
                                textDecoration: 'none',
                              }}
                            >
                              {att.fileName}
                              {att.size ? ` (${Math.max(1, Math.round(att.size / 1024))} KB)` : ''}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <Actions stack>
                    <Button
                      size="sm"
                      variant={isNew ? 'primary' : 'secondary'}
                      icon={isNew ? Check : Undo2}
                      disabled={busyId === m.id}
                      onClick={() => act(m.id, () => messages.run('update', { id: m.id, patch: { status: isNew ? 'handled' : 'new' } }))}
                    >
                      {isNew ? 'Mark handled' : 'Mark as new'}
                    </Button>
                    <Button size="sm" variant="danger" icon={Trash2} disabled={busyId === m.id} onClick={() => del(messages, m)}>
                      Delete
                    </Button>
                  </Actions>
                </div>
              );
            })}
          </div>
        ))}

      {view === 'profiles' &&
        (profiles.records.length === 0 ? (
          <Empty loading={profiles.loading} error={profiles.error}>No profile requests yet.</Empty>
        ) : (
          <div className="adm-list">
            {profiles.records.map((p) => (
              <div key={p.id} className="adm-item is-top">
                <div className="adm-item-body">
                  <div>
                    <h3>
                      {p.name}{' '}
                      {p.status === 'approved' && <Badge tone="ok" icon={CheckCircle2}>Listed</Badge>}
                      {p.status === 'rejected' && <Badge>Declined</Badge>}
                    </h3>
                    <div>{[p.roleType, p.batch, p.title, p.wing, p.email].filter(Boolean).join(' · ')}</div>
                    {p.topics && <div>Topics: {p.topics}</div>}
                    <p className="mt-2 text-sm text-slate-700">{p.bio}</p>
                    <div className="flex gap-3">
                      {p.linkedin && <a href={p.linkedin} target="_blank" rel="noreferrer" className="adm-link">LinkedIn</a>}
                      {p.instagram && <a href={p.instagram} target="_blank" rel="noreferrer" className="adm-link">Instagram</a>}
                    </div>
                    <div className="adm-muted">{fmtDate(p.createdAt)}</div>
                  </div>
                </div>
                <Actions stack>
                  {p.status === 'approved' && (
                    <Button size="sm" icon={MessageCircle} onClick={() => setPlace({ tab: 'chats' })}>Open Chats</Button>
                  )}
                  {p.status !== 'approved' && (
                    <Button size="sm" variant="primary" icon={Check} disabled={busyId === p.id} onClick={() => approve(p)}>
                      Approve &amp; list
                    </Button>
                  )}
                  {p.status !== 'approved' && p.status !== 'rejected' && (
                    <Button
                      size="sm"
                      icon={X}
                      disabled={busyId === p.id}
                      onClick={() => act(p.id, () => profiles.run('update', { id: p.id, patch: { status: 'rejected' } }), 'Request declined.')}
                    >
                      Decline
                    </Button>
                  )}
                  <Button size="sm" variant="danger" icon={Trash2} disabled={busyId === p.id} onClick={() => del(profiles, p)}>
                    Delete
                  </Button>
                </Actions>
              </div>
            ))}
          </div>
        ))}
    </>
  );
}
