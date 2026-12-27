import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  RefreshCw,
  Download,
  CheckCircle2,
  CreditCard,
  XCircle,
  FlaskConical,
  Mail,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  Check,
  X,
  UserCheck,
  PackageCheck,
  Undo2,
  ScanLine,
  ArrowLeft,
  MessageCircle,
} from 'lucide-react';
import { api } from '../../utils/api';
import { downloadTextFile } from '../../utils/cmsExport';
import { useSiteData } from '../../context/SiteDataContext';
import { getDhyuthiFestEvents } from '../../utils/dhyuthi';
import QrCheckInScanner from './QrCheckInScanner';
import { Actions, Badge, BulkBar, Button, Field, FormActions, PageHeader, SearchBar, Tabs, Tick } from './AdminUI';
import { DeleteTicked, useDelete } from './DeleteRecords';
import { StatusSelect, StatusTicked, choicesFor, questionBefore, sendStatus } from './Status';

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
    [data.record, ...(data.records || [])].filter(Boolean).forEach(replace);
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

/** How it was paid, where that is not Razorpay. */
function PaymentBadge({ record }) {
  if (record.paymentMode === 'simulator') return <Badge tone="info" icon={FlaskConical}>Test payment</Badge>;
  return record.paymentMode === 'offline' && isPaid(record) ? <Badge>Paid offline</Badge> : null;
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

function RecheckButton({ rec, run, busyId, act }) {
  if (rec.status !== 'pending' || !rec.razorpayOrderId) return null;
  return (
    <Button
      size="sm"
      icon={CreditCard}
      disabled={busyId === rec.id}
      title="Ask Razorpay if this was paid"
      onClick={() => act(rec.id, () => run('recheck', { id: rec.id }), (o) => o.message || 'Status updated from Razorpay.')}
    >
      Re-check
    </Button>
  );
}

/**
 * Changing the status of orders or registrations by hand: change([records], status).
 * choices: every status of the list. ends: what stops when a paid one is cancelled.
 */
function useStatus({ choices, nameOf, ends, run, act, del }) {
  return (list, to) => {
    const name = list.length === 1 ? nameOf(list[0]) : `${list.length} of them`;
    const question = questionBefore(list, to === 'pending' || to === 'cancelled' ? to : 'paid', { name, ends });
    if (question && !window.confirm(question)) return;
    act(list.length === 1 ? list[0].id : 'many', () => sendStatus(run, list.map((r) => r.id), to).finally(() => del.setPicked(new Set())), `${name}: ${choices.find(([id]) => id === to)[1]}.`);
  };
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
function TickedBar({ rows, del, choices, busy, onStatus }) {
  const ticked = rows.filter((r) => del.picked.has(r.id));
  return (
    <>
      <BulkBar rows={rows} picked={del.picked} setPicked={del.setPicked} hint="Tick rows to change or delete them">
        <StatusTicked count={ticked.length} choices={choices} disabled={busy} onPick={(to) => onStatus(ticked.map((r) => r.id), to)} />
        <DeleteTicked rows={ticked} onAsk={del.ask} disabled={busy} />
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

const ORDER_STATUS = [['pending', 'Payment pending', 'wait'], ['to_collect', 'To hand over', 'info'], ['collected', 'Collected', 'ok'], ['cancelled', 'Cancelled', 'bad']];
const orderStatus = (r) => (isPaid(r) ? (r.fulfilment === 'collected' ? 'collected' : 'to_collect') : r.status);

export function OrdersAdmin({ showToast }) {
  const { records, loading, error, reload, run } = useRecords('merch');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('to_collect');
  const [busyId, act] = useAction(showToast);
  const del = useDeleteRecords({ run, reload, showToast, what: 'The order disappears here and from the student portal.' });
  const nameOf = (r) => r.printDetails?.name || r.customer?.name || r.ebMember?.name || r.customer?.rollNo;
  const toDelete = (r) => ({ id: r.id, name: `${r.id} (${nameOf(r) || 'no name'})`, pending: r.status === 'pending' });
  const change = useStatus({ choices: ORDER_STATUS, nameOf: (r) => nameOf(r) || r.id, ends: 'The order leaves the list of things to hand over.', run, act, del });

  const inFilter = (id) => (r) =>
    id === 'to_collect'
      ? isPaid(r) && r.fulfilment !== 'collected'
      : id === 'collected'
        ? isPaid(r) && r.fulfilment === 'collected'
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
      {visible.length > 0 && (
        <TickedBar rows={visible.map(toDelete)} del={del} choices={ORDER_STATUS} busy={Boolean(busyId)} onStatus={(ids, to) => change(visible.filter((r) => ids.includes(r.id)), to)} />
      )}
      {visible.length === 0 ? (
        <Empty loading={loading} error={error}>No orders in this view.</Empty>
      ) : (
        <RecordTable heads={['Order', 'Student and items', 'Status', 'Actions']}>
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
                  <StatusSelect name={nameOf(r) || r.id} value={orderStatus(r)} choices={choicesFor(r, ORDER_STATUS)} disabled={busy} onPick={(to) => change([r], to)} />
                  <div className="adm-badges"><PaymentBadge record={r} /></div>
                  {r.paymentId && r.status !== 'pending' && <div className="adm-muted mt-1">{r.paymentId}</div>}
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
                    <RecheckButton {...{ rec: r, run, busyId, act }} />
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

/* ---------------------------------------------------------------- Fest registrations */

const PASS_STATUS = [['pending', 'Payment pending', 'wait'], ['confirmed', 'Confirmed', 'ok'], ['checked_in', 'Checked in', 'ok'], ['cancelled', 'Cancelled', 'bad']];
const passStatus = (r) => (isPaid(r) ? (r.checkedIn ? 'checked_in' : 'confirmed') : r.status);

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
  const change = useStatus({ choices: PASS_STATUS, nameOf: (r) => r.teamName || r.leader?.name || r.id, ends: 'The entry pass stops working.', run, act, del });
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

      {visible.length > 0 && (
        <TickedBar rows={visible.map(toDelete)} del={del} choices={PASS_STATUS} busy={Boolean(busyId)} onStatus={(ids, to) => change(visible.filter((r) => ids.includes(r.id)), to)} />
      )}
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
                    <StatusSelect name={r.teamName || r.leader?.name || r.id} value={passStatus(r)} choices={choicesFor(r, PASS_STATUS)} disabled={busy} onPick={(to) => change([r], to)} />
                    <div className="adm-badges">
                      <PaymentBadge record={r} />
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
                      <RecheckButton {...{ rec: r, run, busyId, act }} />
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

const PROFILE_STATUS = [['pending', 'Waiting', 'wait'], ['approved', 'Listed', 'ok'], ['rejected', 'Declined', 'bad']];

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

  const setProfile = (p, status) => {
    if (status === 'approved') return approve(p);
    if (p.status === 'approved' && !window.confirm(`Take ${p.name} off People? They disappear from Chat with a Student, and what you changed about them there is lost.`)) return undefined;
    return act(p.id, async () => {
      const { removed, updatedAt } = await sendStatus(profiles.run, [p.id], status);
      if (removed) applyServerChange((content) => ({ ...content, directory: content.directory.filter((x) => x.id !== removed) }), updatedAt);
    }, `${p.name}: ${PROFILE_STATUS.find(([id]) => id === status)[1]}.`);
  };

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
                      onClick={() => act(m.id, () => sendStatus(messages.run, [m.id], isNew ? 'handled' : 'new'))}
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
                    <h3>{p.name}</h3>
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
                  <StatusSelect name={p.name} value={p.status} choices={PROFILE_STATUS} disabled={busyId === p.id} onPick={(to) => setProfile(p, to)} />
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
                      onClick={() => setProfile(p, 'rejected')}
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
