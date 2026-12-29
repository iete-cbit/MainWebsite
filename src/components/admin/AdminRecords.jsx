import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Check,
  CheckCircle2,
  CreditCard,
  Download,
  FlaskConical,
  PackageCheck,
  RefreshCw,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Undo2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { api } from '../../utils/api';
import { downloadTextFile } from '../../utils/cmsExport';
import { useSiteData } from '../../context/SiteDataContext';
import { keyOf } from '../../utils/arrange';
import { asItIsNow } from '../../utils/current';
import { getDhyuthiFestEvents } from '../../utils/dhyuthi';
import QrCheckInScanner from './QrCheckInScanner';
import { BackLink, Badge, Button, Facts, Field, FormActions, OpenHead, PageHeader, PickBar, PickList, PickRow, Tabs, Task } from './AdminUI';
import { DeleteTicked, useDelete } from './DeleteRecords';
import { StatusSelect, StatusTicked, choicesFor, questionBefore, sendStatus } from './Status';
import { ListTools, NothingFound, useArrange } from './ListTools';
import { orderFields, passFields } from './listFields';
import { rupees, toCsv } from './memberHelpers';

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

  // The names of events and plans as they are now
  const { membershipPlans, dhyuthiEvents, eventDivisions } = useSiteData().siteData;
  const shown = useMemo(
    () => records.map((r) => asItIsNow(r, { membershipPlans, dhyuthiEvents, eventDivisions })),
    [records, membershipPlans, dhyuthiEvents, eventDivisions]
  );
  return { records: shown, loading, error, reload, run, remove, add, replace };
}

export const fmtDate = (iso) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

export function isPaid(r) {
  return r.status === 'paid' || r.status === 'confirmed';
}

/** How it was paid, where that is not Razorpay. */
function PaymentBadge({ record }) {
  if (record.paymentMode === 'simulator') return <Badge tone="info" icon={FlaskConical}>Test payment</Badge>;
  return record.paymentMode === 'offline' && isPaid(record) ? <Badge>Paid offline</Badge> : null;
}

export function Empty({ loading, error, children }) {
  if (error) return <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>;
  return <div className="adm-list adm-empty">{loading ? 'Loading...' : children}</div>;
}

/** One action at a time, with its message. busyId: the record it is about, or 'many' */
export function useAction(showToast) {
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

/**
 * What orders and registrations have in common: the ticked ones, the one that is open, the status by
 * hand, and deleting.
 * choices   every status of the list
 * what      what is deleted, for the question
 * ends      what stops when a paid one is cancelled
 */
function useRecordList(kind, { showToast, choices, nameOf, labelOf, what, ends }) {
  const store = useRecords(kind);
  const { run, reload } = store;
  const [busyId, act] = useAction(showToast);
  const [picked, setPicked] = useState(() => new Set());
  const [panel, setPanel] = useState({ id: '', part: '' });
  /** Another list: nobody is ticked or open there. */
  const fresh = () => {
    setPicked(new Set());
    setPanel({ id: '', part: '' });
  };
  const toDelete = (r) => ({ id: r.id, name: labelOf(r), pending: r.status === 'pending' });
  const del = useDelete({
    remove: (ids) => run('delete', { ids }),
    note: (rows) =>
      `${what}${rows.some((r) => r.pending) ? ' If a payment is still pending and gets paid later, it will not show up here.' : ''} Payments stay in Razorpay and are not refunded.`,
    showToast,
    onDone: () => {
      fresh();
      reload();
    },
  });
  const change = (list, to) => {
    const name = list.length === 1 ? nameOf(list[0]) : `${list.length} of them`;
    const question = questionBefore(list, to === 'pending' || to === 'cancelled' ? to : 'paid', { name, ends });
    if (question && !window.confirm(question)) return;
    act(list.length === 1 ? list[0].id : 'many', () => sendStatus(run, list.map((r) => r.id), to).finally(() => setPicked(new Set())), `${name}: ${choices.find(([id]) => id === to)[1]}.`);
  };
  return { ...store, busyId, act, picked, setPicked, panel, setPanel, fresh, change, choices, askDelete: (rows) => del.ask(rows.map(toDelete)), toDelete, ask: del.ask, dialog: del.dialog };
}

/** Bar at the bottom for the ticked ones. next: { name, icon, status, for } the usual next step */
function RecordBar({ list, visible, next }) {
  const ticked = visible.filter((r) => list.picked.has(r.id));
  if (!ticked.length) return list.dialog || null;
  const busy = Boolean(list.busyId);
  const due = ticked.filter(next.for);
  return (
    <>
      <PickBar count={ticked.length} onClear={() => list.setPicked(new Set())}>
        <Button size="sm" variant="primary" icon={next.icon} disabled={!due.length || busy} onClick={() => list.change(due, next.status)}>{next.name} ({due.length})</Button>
        <StatusTicked count={ticked.length} choices={list.choices} disabled={busy} onPick={(to) => list.change(ticked, to)} />
        <DeleteTicked rows={ticked.map(list.toDelete)} onAsk={list.ask} disabled={busy} />
      </PickBar>
      {list.dialog}
    </>
  );
}

/** The student portal shows a record to whoever owns its email, so a wrong one has to be fixable. */
function EmailEditor({ current = '', busy, onSave, onDone }) {
  const [email, setEmail] = useState(current);
  const next = email.trim();
  return (
    <form
      className="adm-iv-sheet"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(next);
      }}
    >
      <Field label="Email for this record" type="email" required value={email} onChange={setEmail} note="The student sees it in their portal after signing in with this email." />
      <FormActions onCancel={onDone}>
        <Button type="submit" variant="primary" disabled={busy || !next || next.toLowerCase() === current.toLowerCase()}>Save email</Button>
      </FormActions>
    </form>
  );
}

/** What "Open" shows about an order or a registration. parts: [{ id, label, show }] */
function RecordPanel({ list, record: r, name, email, phone, buttons, parts }) {
  const busy = list.busyId === r.id;
  const { part } = list.panel;
  const close = () => list.setPanel({ id: '', part: '' });
  const canRecheck = r.status === 'pending' && r.razorpayOrderId;
  const all = [
    ...parts,
    {
      id: 'email',
      label: 'Change email',
      show: () => (
        <EmailEditor
          current={email}
          busy={busy}
          onDone={close}
          onSave={(contactEmail) => list.act(r.id, async () => { await list.run('update', { id: r.id, patch: { contactEmail } }); close(); }, 'Email updated. The student can now see this after signing in with it.')}
        />
      ),
    },
  ];
  return (
    <div className="adm-panel adm-person">
      <OpenHead name={name} email={email} phone={phone} busy={busy} onDelete={() => list.askDelete([r])} />
      {(buttons || canRecheck) && (
        <div className="adm-person-do">
          {buttons}
          {canRecheck && (
            <Button size="sm" icon={CreditCard} disabled={busy} title="Ask Razorpay if this was paid" onClick={() => list.act(r.id, () => list.run('recheck', { id: r.id }), (o) => o.message || 'Status updated from Razorpay.')}>
              Re-check payment
            </Button>
          )}
        </div>
      )}
      <Tabs items={all} value={part} onChange={(next) => list.setPanel({ id: r.id, part: next })} label={`About ${name}`} />
      {all.find((p) => p.id === part)?.show({ busy, close })}
    </div>
  );
}

const paymentText = (r) => [r.paymentMode === 'simulator' ? 'Test payment' : r.paymentMode === 'offline' ? 'Paid offline' : '', r.status !== 'pending' && r.paymentId].filter(Boolean).join(' · ');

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
const orderName = (r) => r.printDetails?.name || r.customer?.name || r.ebMember?.name || r.customer?.rollNo;
const orderWords = (r) => [
  r.id, r.printDetails?.name, r.printDetails?.rollNo, r.customer?.name, r.customer?.rollNo, r.customer?.email, r.ebMember?.role, ...(r.lines || []).map((l) => l.title),
].join(' ');
const ORDER_FIELDS = orderFields({ statuses: ORDER_STATUS, statusOf: orderStatus, nameOf: orderName });
const itemText = (l) => `${l.qty} × ${l.title} (${l.size} · ${l.color})`;

function OrderRow({ order: r, list }) {
  const name = orderName(r) || r.id;
  const busy = list.busyId === r.id;
  const { rollNo } = r.printDetails?.rollNo ? r.printDetails : r.customer || {};
  const open = list.panel.id === r.id;
  const setCollected = (collected) =>
    list.act(r.id, () => list.run('update', { id: r.id, patch: { fulfilment: collected ? 'collected' : 'to_collect' } }), collected ? `${r.id} marked collected.` : 'Marked as not collected.');
  const toHandOver = orderStatus(r) === 'to_collect';
  return (
    <PickRow
      id={r.id}
      name={name}
      title={(
        <>
          <div className="adm-cell-line"><strong>{name}</strong></div>
          <div className="adm-muted">{[rollNo, r.ebMember?.role].filter(Boolean).join(' · ')}</div>
        </>
      )}
      info={(
        <>
          {r.lines?.map((l, i) => <div key={i}><strong>{l.qty} × {l.title}</strong> ({l.size} · {l.color})</div>)}
          <div className="adm-cell-line"><span className="adm-muted">{rupees(r.amount)} · {fmtDate(r.createdAt)}</span><PaymentBadge record={r} /></div>
        </>
      )}
      status={<StatusSelect name={name} value={orderStatus(r)} choices={choicesFor(r, ORDER_STATUS)} disabled={busy} onPick={(to) => list.change([r], to)} />}
      action={toHandOver && <Button size="sm" variant="primary" icon={PackageCheck} disabled={busy} onClick={() => setCollected(true)} aria-label={`Mark collected: ${name}`}>Collected</Button>}
      open={open}
      onOpen={() => list.setPanel(open ? { id: '', part: '' } : { id: r.id, part: 'order' })}
    >
      <RecordPanel
        list={list}
        record={r}
        name={name}
        email={r.customer?.email}
        phone={r.customer?.phone}
        buttons={orderStatus(r) === 'collected' && <Button size="sm" icon={Undo2} disabled={busy} onClick={() => setCollected(false)}>Undo collected</Button>}
        parts={[{
          id: 'order',
          label: 'Order',
          show: () => (
            <Facts
              items={[
                ['Order ID', r.id],
                ['Ordered on', fmtDate(r.createdAt)],
                ['Payment', paymentText(r)],
                ['Name to print', r.printDetails?.name || r.customer?.name],
                ['Roll number to print', rollNo],
                ['Executive Board post', r.ebMember?.role],
                ['Before discounts', r.subtotal ? rupees(r.subtotal) : ''],
                ['Discount', Number(r.memberDiscount) > 0 ? `${rupees(r.memberDiscount)} as a member${r.appliedPlanName ? ` (${r.appliedPlanName})` : ''}` : Number(r.discount) > 0 ? rupees(r.discount) : 'None'],
                ['Total', rupees(r.amount)],
                ...(r.adminNote ? [['Note', r.adminNote]] : []),
              ]}
            >
              <div className="adm-wide">
                <div className="adm-muted">Items</div>
                {r.lines?.map((l, i) => <div key={i}><strong>{itemText(l)}</strong></div>)}
              </div>
            </Facts>
          ),
        }]}
      />
    </PickRow>
  );
}

export function OrdersAdmin({ showToast }) {
  const { desk } = useSiteData().siteData.siteDetails;
  const list = useRecordList('merch', {
    showToast,
    choices: ORDER_STATUS,
    nameOf: (r) => orderName(r) || r.id,
    labelOf: (r) => `${r.id} (${orderName(r) || 'no name'})`,
    what: 'The order disappears here and from the student portal.',
    ends: 'The order leaves the list of things to hand over.',
  });
  const { records, loading, error, reload } = list;
  const arrange = useArrange({ onFilter: list.fresh });
  const [filter, setFilter] = useState('to_collect');

  const inFilter = (id) => (r) => (id === 'to_collect' || id === 'collected' ? orderStatus(r) === id : statusFilter(id)(r));
  const filters = [
    { id: 'to_collect', label: 'To hand over' },
    { id: 'collected', label: 'Collected' },
    ...STATUS_FILTERS,
  ].map((t) => ({ ...t, count: records.filter(inFilter(t.id)).length }));
  const tools = arrange({ rows: records.filter(inFilter(filter)), fields: ORDER_FIELDS, searchOf: orderWords });
  const visible = tools.rows;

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
      <PageHeader title="Merch orders" text={`Hand the items over at the ${desk} desk, then press Collected.`}>
        <Button icon={RefreshCw} spin={loading} onClick={reload}>Refresh</Button>
        <Button icon={Download} onClick={exportCsv}>Export CSV</Button>
      </PageHeader>
      <Tabs items={filters} value={filter} onChange={(next) => { setFilter(next); list.fresh(); }} label="Filter Merch orders" />
      <ListTools tools={tools} placeholder="Search by order ID, print name, roll number, email or item" usual="Newest first" />
      {visible.length === 0 && tools.isArranged && !loading && !error ? <NothingFound /> : visible.length === 0 ? (
        <Empty loading={loading} error={error}>{filter === 'to_collect' ? 'Nothing to hand over.' : 'No orders in this view.'}</Empty>
      ) : (
        <PickList ids={visible.map((r) => r.id)} picked={list.picked} setPicked={list.setPicked} hasAction={visible.some((r) => orderStatus(r) === 'to_collect')}>
          {visible.map((r) => <OrderRow key={r.id} order={r} list={list} />)}
        </PickList>
      )}
      <RecordBar list={list} visible={visible} next={{ name: 'Collected', icon: PackageCheck, status: 'collected', for: (r) => orderStatus(r) === 'to_collect' }} />
    </>
  );
}

/* ---------------------------------------------------------------- Fest registrations */

const PASS_STATUS = [['pending', 'Payment pending', 'wait'], ['confirmed', 'Confirmed', 'ok'], ['checked_in', 'Checked in', 'ok'], ['cancelled', 'Cancelled', 'bad']];
const passStatus = (r) => (isPaid(r) ? (r.checkedIn ? 'checked_in' : 'confirmed') : r.status);
const passName = (r) => r.teamName || r.leader?.name || r.id;
const passWords = (r) => [r.id, r.teamName, r.leader?.name, r.leader?.rollNo, r.leader?.email, r.college].join(' ');

function PassEditor({ pass: r, busy, onSave, onDone }) {
  const [draft, setDraft] = useState({
    slot: r.slot || '',
    whatsappLink: r.whatsappLink || '',
    specialNotes: r.specialNotes || '',
    certificateIssued: Boolean(r.certificateIssued),
    certificateTitle: r.certificateTitle || '',
    certificateUrl: r.certificateUrl || '',
  });
  const set = (key) => ({ value: draft[key], onChange: (v) => setDraft({ ...draft, [key]: v }) });
  return (
    <>
      <div className="adm-fields">
        <Field label="Their own slot or lab (instead of the event's)" placeholder="e.g. Slot B · 11:30 AM · Lab 204" {...set('slot')} />
        <Field label="Extra link only for this team (optional)" type="url" placeholder="https://chat.whatsapp.com/..." {...set('whatsappLink')} />
        <Field label="Note only for this team (optional)" wide rows={2} placeholder="e.g. Bench 4, problem statement pack B." {...set('specialNotes')} />
        <Field label="Certificate title (optional)" placeholder="e.g. Certificate of Merit · 1st Place" {...set('certificateTitle')} />
        <Field label="Certificate PDF or Drive link (optional)" type="url" placeholder="https://drive.google.com/..." {...set('certificateUrl')} />
        <label className="adm-check adm-wide">
          <input type="checkbox" checked={draft.certificateIssued} onChange={(e) => setDraft({ ...draft, certificateIssued: e.target.checked })} />
          Issue the event certificate now (also issued automatically at check-in)
        </label>
      </div>
      <FormActions onCancel={onDone}>
        <Button variant="primary" disabled={busy} onClick={() => onSave(draft)}>Save pass details</Button>
      </FormActions>
    </>
  );
}

/** One registration. ofOne: the list is about a single event, so its name need not be in every line. */
function PassRow({ pass: r, list, ofOne, hasFees }) {
  const name = passName(r);
  const busy = list.busyId === r.id;
  const open = list.panel.id === r.id;
  const isSeat = r.source === 'seat';
  const leader = r.leader || {};
  const idUnknown = r.isIsfMember && !r.waiverVerified;
  const setCheckedIn = (checkedIn) => list.act(r.id, () => list.run('update', { id: r.id, patch: { checkedIn } }));
  const fee = Number(r.amount) > 0 ? rupees(r.amount) : 'Free';
  return (
    <PickRow
      id={r.id}
      name={name}
      title={(
        <>
          <div className="adm-cell-line"><strong>{name}</strong></div>
          <div className="adm-muted">{[leader.name !== name && leader.name, leader.rollNo, !isSeat && r.college].filter(Boolean).join(' · ')}</div>
        </>
      )}
      info={(
        <>
          {!ofOne && <div><strong>{r.eventName}</strong></div>}
          <div className="adm-cell-line">
            <span className="adm-muted">{[(hasFees || !ofOne) && fee, fmtDate(r.createdAt), r.teammates?.length > 0 && `${r.teammates.length + 1} people`].filter(Boolean).join(' · ')}</span>
            <PaymentBadge record={r} />
          </div>
          {idUnknown && <div className="adm-warn">ISF ID not found. Check their ID card.</div>}
        </>
      )}
      status={<StatusSelect name={name} value={passStatus(r)} choices={choicesFor(r, PASS_STATUS)} disabled={busy} onPick={(to) => list.change([r], to)} />}
      action={passStatus(r) === 'confirmed' && <Button size="sm" variant="primary" icon={UserCheck} disabled={busy} onClick={() => setCheckedIn(true)} aria-label={`Check in ${name}`}>Check in</Button>}
      open={open}
      onOpen={() => list.setPanel(open ? { id: '', part: '' } : { id: r.id, part: 'pass' })}
    >
      <RecordPanel
        list={list}
        record={r}
        name={leader.name || name}
        email={leader.email}
        phone={leader.phone}
        buttons={passStatus(r) === 'checked_in' && <Button size="sm" icon={Undo2} disabled={busy} onClick={() => setCheckedIn(false)}>Undo check-in</Button>}
        parts={[
          {
            id: 'pass',
            label: 'Registration',
            show: () => (
              <>
                {(r.certificateIssued || r.certificateUrl || r.checkedIn || r.isIsfMember) && (
                  <div className="adm-cell-line">
                    {(r.certificateIssued || r.certificateUrl || r.checkedIn) && <Badge tone="info" icon={Check}>Certificate ready</Badge>}
                    {r.isIsfMember && <Badge tone={r.waiverVerified ? 'ok' : 'wait'} icon={r.waiverVerified ? ShieldCheck : ShieldAlert}>{r.waiverVerified ? 'ISF member' : 'ISF ID not found'}</Badge>}
                  </div>
                )}
                <Facts
                  items={[
                    ['Pass', r.id],
                    ['Event', r.eventName],
                    ['Registered on', fmtDate(r.createdAt)],
                    ...(r.track ? [['Track', r.track]] : []),
                    [isSeat ? 'Participant' : 'Leader', leader.name],
                    ['Roll number', leader.rollNo],
                    ['College', r.college || leader.college],
                    ...(r.teammates?.length ? [['Teammates', r.teammates.join(', ')]] : []),
                    ['Fee and payment', [fee, paymentText(r)].filter(Boolean).join(' · ')],
                    ...(r.isIsfMember ? [['ISF member ID', r.isfMemberId, idUnknown && 'Not on the members list. Check their ID card at the desk.']] : []),
                    ...(r.customAnswers || []).map((a) => [a.label, a.value]),
                    ...(r.slot ? [['Slot', r.slot]] : []),
                    ...(r.whatsappLink ? [['WhatsApp link of their own', r.whatsappLink]] : []),
                    ...(r.specialNotes ? [['Note in their portal', r.specialNotes]] : []),
                  ]}
                />
              </>
            ),
          },
          ...(isPaid(r) ? [{
            id: 'slot',
            label: 'Slot, pass and certificate',
            show: ({ close }) => (
              <PassEditor
                pass={r}
                busy={busy}
                onDone={close}
                onSave={(patch) => list.act(r.id, async () => { await list.run('update', { id: r.id, patch }); close(); }, 'Pass details saved. The student sees them in their portal.')}
              />
            ),
          }] : []),
        ]}
      />
    </PickRow>
  );
}

/** lockedEvent: opened from one event under Events, with only its registrations. */
export function RegistrationsAdmin({ showToast, place, lockedEvent = null }) {
  const { siteData } = useSiteData();
  const list = useRecordList('fest', {
    showToast,
    choices: PASS_STATUS,
    nameOf: passName,
    labelOf: (r) => `${passName(r)} (${r.eventName || r.id})`,
    what: 'The registration and its entry pass stop working.',
    ends: 'The entry pass stops working.',
  });
  const { records, loading, error, reload, replace } = list;
  const arrange = useArrange({ start: place?.event ? { event: keyOf(place.event) } : {}, onFilter: list.fresh });
  const [filter, setFilter] = useState(lockedEvent && !lockedEvent.hasPayments ? 'all' : 'paid');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Keep regular event registrations (source === 'seat') strictly inside Events -> Open -> Registrations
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

  const eventId = events.find(([id]) => keyOf(id) === arrange.filter('event'))?.[0] || 'all';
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

  const inTab = baseRecords.filter(activeTabMatcher(activeFilter));
  const tools = arrange({
    rows: inTab,
    // The questions are those of one event
    fields: passFields(lockedEvent || eventId !== 'all' ? ofEvent : [], { statuses: PASS_STATUS, statusOf: passStatus, nameOf: passName, events: lockedEvent ? null : events }),
    searchOf: passWords,
  });
  const visible = tools.rows;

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

  return (
    <>
      {lockedEvent && <BackLink onClick={lockedEvent.onBack}>Back to Events</BackLink>}
      <PageHeader
        title={lockedEvent ? lockedEvent.name : 'Fest registrations'}
        text={`${confirmed.length} confirmed ${lockedEvent ? 'registration' : 'team'}${confirmed.length === 1 ? '' : 's'} · ${confirmed.filter((r) => r.checkedIn).length} checked in. Scan their QR code at the entry, or press Check in.`}
      >
        <Button icon={RefreshCw} spin={loading} onClick={reload}>Refresh</Button>
        <Button icon={Download} onClick={exportCsv}>Export CSV</Button>
        <Button variant={scannerOpen ? 'secondary' : 'primary'} icon={ScanLine} aria-expanded={scannerOpen} onClick={() => setScannerOpen((v) => !v)}>
          {scannerOpen ? 'Hide scanner' : 'Scan QR'}
        </Button>
      </PageHeader>

      {scannerOpen && (
        <QrCheckInScanner
          expectedEventId={scanTargetId}
          eventLabel={scanTargetLabel}
          onCheckedIn={(rec) => replace(rec)}
          onClose={() => setScannerOpen(false)}
        />
      )}
      {lockedEvent && (
        <div className="adm-card">
          <Task
            title="Registrations on the website"
            badge={regOpen ? <Badge tone="ok" icon={CheckCircle2}>Open</Badge> : <Badge tone="bad" icon={XCircle}>Stopped</Badge>}
            text={regOpen ? 'Students can register on the page of this event.' : 'Nobody can register for this event now.'}
          >
            <Button variant={regOpen ? 'danger' : 'success'} icon={regOpen ? XCircle : CheckCircle2} onClick={lockedEvent.onToggleOpen}>
              {regOpen ? 'Stop registrations' : 'Accept registrations'}
            </Button>
          </Task>
        </div>
      )}

      <Tabs items={filters} value={activeFilter} onChange={(next) => { setFilter(next); list.fresh(); }} label={`Filter ${lockedEvent ? lockedEvent.name : 'Fest registrations'}`} />
      <ListTools
        tools={tools}
        placeholder="Search by name, team, roll number, email or pass ID"
        main={lockedEvent ? undefined : { id: 'event', all: 'All events', label: 'Event', every: true }}
        usual="Newest first"
      />

      {visible.length === 0 && tools.isArranged && !loading && !error ? <NothingFound /> : visible.length === 0 ? (
        <Empty loading={loading} error={error}>No registrations in this view.</Empty>
      ) : (
        <PickList ids={visible.map((r) => r.id)} picked={list.picked} setPicked={list.setPicked} hasAction={visible.some((r) => passStatus(r) === 'confirmed')}>
          {visible.map((r) => <PassRow key={r.id} pass={r} list={list} ofOne={Boolean(lockedEvent) || eventId !== 'all'} hasFees={showPaymentFilters} />)}
        </PickList>
      )}
      <RecordBar list={list} visible={visible} next={{ name: 'Check in', icon: UserCheck, status: 'checked_in', for: (r) => passStatus(r) === 'confirmed' }} />
    </>
  );
}
