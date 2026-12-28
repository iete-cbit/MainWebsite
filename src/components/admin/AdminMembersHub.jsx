import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CreditCard,
  Download,
  FlaskConical,
  Hourglass,
  IdCard,
  Pencil,
  RefreshCw,
  Trash2,
  Undo2,
  Upload,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../utils/api';
import { downloadTextFile } from '../../utils/cmsExport';
import { membershipDetails, rollOf } from '../../utils/duplicates';
import { STUDY_YEARS, currentStudyYear, rollYear, withRoll, yearDoubt, yearName } from '../../utils/studyYear';
import { useSiteData } from '../../context/SiteDataContext';
import YearNote from '../YearNote';
import { Actions, Badge, BulkBar, Button, Field, FormActions, PageHeader, SearchBar, Tabs, Tick } from './AdminUI';
import { isPaid, useRecords } from './AdminRecords';
import { DeleteTicked, useDelete } from './DeleteRecords';
import Duplicates, { findDuplicates, liveRolls } from './Duplicates';
import EditDetails from './EditDetails';
import FormUpload from './FormUpload';
import { StatusSelect, StatusTicked, choicesFor, questionBefore, sendStatus } from './Status';
import { fmtShortDate, todayIst, toCsv, rupees, matchesQuery } from './memberHelpers';

/* ---------------------------------------------------------------- small parts */

function PaymentBadge({ rec }) {
  if (!rec) return null;
  if (rec.paymentMode === 'simulator' && isPaid(rec)) {
    return (
      <>
        <Badge tone="ok" icon={CheckCircle2}>Paid</Badge>
        <Badge tone="info" icon={FlaskConical}>Test</Badge>
      </>
    );
  }
  return isPaid(rec) ? <Badge tone="ok" icon={CheckCircle2}>{rec.amount === 0 ? 'Confirmed' : 'Paid'}</Badge> : null;
}

/** The year they are in now, not the one they applied in. */
function yearText(row) {
  const year = currentStudyYear(row.app || row.active);
  return year > 4 ? 'Finished' : yearName(year) || row.customer.year || '';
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

/* ---------------------------------------------------------------- bulk bars */

const waiting = (r) => r.hqStatus === 'applied' || r.hqStatus === 'in_process';

const DECISIONS = [
  { to: 'in_process', action: 'process-members', name: 'In process', forAll: 'All in process', icon: Hourglass, variant: 'wait', confirm: 'Put in process', solid: 'wait', did: 'in process' },
  { to: 'accepted', action: 'bulk-accept-members', name: 'Accept', forAll: 'Accept all', icon: Check, variant: 'success', confirm: 'Accept', solid: 'success', did: 'accepted' },
  { to: 'rejected', action: 'bulk-reject-members', name: 'Reject', forAll: 'Reject all', icon: X, variant: 'danger', confirm: 'Reject', solid: 'danger-solid', did: 'rejected' },
];

/**
 * One decision for many students: the ticked ones, or everyone shown when nobody is ticked. Under
 * "All paid", everyone means those who still wait: earlier decisions only change when they are ticked.
 * What `children` do, such as deleting, is only for ticked ones. Unpaid ones have nothing to decide.
 */
function DecideMany({ view, rows, picked, setPicked, canEmail, busy, onDecide, children }) {
  const [open, setOpen] = useState('');
  const [acceptedAt, setAcceptedAt] = useState(todayIst());
  const [expiresAt, setExpiresAt] = useState('');
  const [reason, setReason] = useState('');
  const [sendEmails, setSendEmails] = useState(Boolean(canEmail));

  const unpaid = view === 'pending' || view === 'cancelled';
  const ticked = rows.filter((r) => picked.has(r.id));
  const from = ticked.length ? ticked : view === 'all' || view === 'due' ? rows.filter(waiting) : rows;
  const targets = (to) => from.filter((r) => r.isPaid && r.hqStatus !== to);
  // Accepted members are rejected one by one, or by ticking them under All paid
  const shown = unpaid ? [] : DECISIONS.filter((d) => d.to !== view && !(view === 'accepted' && d.to === 'rejected'));
  const chosen = shown.find((d) => d.to === open);
  const list = chosen ? targets(open) : [];
  const n = list.length;
  const members = list.filter((r) => r.hqStatus === 'accepted').length;

  const confirm = async () => {
    const options = { in_process: {}, accepted: { acceptedAt, expiresAt, sendEmails }, rejected: { reason, sendEmails } }[open];
    if (await onDecide(chosen, list.map((r) => r.id), options)) setOpen('');
  };

  const hint = unpaid
    ? 'Tick applications to change or delete them'
    : view === 'all' || view === 'due'
      ? 'Nobody ticked: the buttons are for everyone who still waits'
      : 'Nobody ticked: the buttons are for everyone in this list';

  return (
    <BulkBar
      {...{ rows, picked, setPicked, hint }}
      panel={n > 0 && (
        <div className={`adm-panel ${open === 'accepted' ? 'adm-panel--ok' : open === 'rejected' ? 'adm-panel--bad' : ''}`}>
          <h3>{{ in_process: `Put ${n} application${n === 1 ? '' : 's'} in process`, accepted: `Accept ${n} membership${n === 1 ? '' : 's'}`, rejected: `Reject ${n} membership${n === 1 ? '' : 's'}` }[open]}</h3>
          {open !== 'accepted' && members > 0 && (
            <p className="adm-warn">{members} of them {members === 1 ? 'is a member' : 'are members'} now. Their membership stops, and they leave EB recruitment and the Executive Board until you accept them again.</p>
          )}
          {open === 'in_process' && <p>They stay pending until IETE HQ answers. No email is sent.</p>}
          {open === 'accepted' && (
            <div className="adm-fields">
              <Field label="Accepted on" type="date" value={acceptedAt} onChange={setAcceptedAt} />
              <Field label="Expires on (blank = auto from plan)" type="date" value={expiresAt} onChange={setExpiresAt} />
            </div>
          )}
          {open === 'rejected' && <Field label="Reason shown to all of them (optional)" placeholder="e.g. Incomplete form or mismatch in ID card" value={reason} onChange={setReason} />}
          {open !== 'in_process' && canEmail && (
            <label className="adm-check">
              <input type="checkbox" checked={sendEmails} onChange={(e) => setSendEmails(e.target.checked)} />
              Email the students about this decision
            </label>
          )}
          <FormActions onCancel={() => setOpen('')}>
            <Button variant={chosen.solid} icon={chosen.icon} disabled={Boolean(busy)} onClick={confirm}>{busy || `${chosen.confirm} ${n}`}</Button>
          </FormActions>
        </div>
      )}
    >
      {shown.map((d) => (
        <Button key={d.to} size="sm" variant={d.variant} icon={d.icon} disabled={!targets(d.to).length || Boolean(busy)} aria-expanded={open === d.to} onClick={() => setOpen(open === d.to ? '' : d.to)}>
          {ticked.length ? d.name : d.forAll} ({targets(d.to).length})
        </Button>
      ))}
      {children}
    </BulkBar>
  );
}

function BulkCards({ rows, picked, setPicked, busy, onCard, children }) {
  // Only members with an application have an HQ card
  const ids = rows.filter((r) => picked.has(r.id) && r.app).map((r) => r.id);
  return (
    <BulkBar {...{ rows, picked, setPicked }} hint="Tick members to change or delete them">
      <Button size="sm" icon={IdCard} disabled={!ids.length || busy} onClick={() => onCard(ids, true)}>
        Mark card issued ({ids.length})
      </Button>
      <Button size="sm" icon={Undo2} disabled={!ids.length || busy} onClick={() => onCard(ids, false)}>
        Card pending ({ids.length})
      </Button>
      {children}
    </BulkBar>
  );
}

/* ---------------------------------------------------------------- top cards */

function AddMember({ accepted, busy, onSave, onClose }) {
  const { siteData } = useSiteData();
  const [form, setForm] = useState({
    name: '', rollNo: '', email: '', phone: '', branch: 'ECE', year: '', planId: '', amount: '',
    hqStatus: accepted ? 'accepted' : 'applied', ieteMemberId: '', acceptedAt: '', note: '',
  });
  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(form); }} className="adm-card adm-card--edit">
      <div className="adm-card-head">
        <h3>Add a member who paid offline</h3>
        <Button size="icon" icon={X} aria-label="Close" title="Close" onClick={onClose} />
      </div>
      <div className="adm-fields adm-fields--3">
        <Field label="Full name" required {...set('name')} />
        <Field label="Roll number" required value={form.rollNo} onChange={(rollNo) => setForm(withRoll(form, rollNo))} />
        <Field label="Year of study today" required options={[['', 'Choose'], ...STUDY_YEARS.map((y) => [y, y])]} {...set('year')} note="Filled in from a CBIT roll number." />
        <div className="adm-wide adm-only-note">
          <YearNote rollNo={form.rollNo} year={form.year} isCbit about="them" hint="If the year is right anyway, just save." onUse={(year) => setForm({ ...form, year })} />
        </div>
        <Field
          label="Branch"
          options={siteData.formOptions.branches.map((b) => [b.value, b.label])}
          allowCustom
          customLabel="Choose another…"
          customPlaceholder="e.g. M.Tech VLSI, Visiting Student"
          {...set('branch')}
        />
        <Field label="Email" type="email" {...set('email')} />
        <Field label="Phone" {...set('phone')} />
        <Field label="Amount paid (₹)" {...set('amount')} />
        <Field label="Plan" options={[['', 'Not set'], ...siteData.membershipPlans.map((p) => [p.id, p.name])]} {...set('planId')} />
        <Field label="Membership" options={[['applied', 'New'], ['in_process', 'In process at IETE HQ'], ['accepted', 'Already accepted']]} {...set('hqStatus')} />
        <Field label="IETE HQ member ID" placeholder="Optional" {...set('ieteMemberId')} />
        <div className="adm-span-2"><Field label="Note" placeholder="e.g. paid cash 12 Jan" {...set('note')} /></div>
      </div>
      <FormActions onCancel={onClose}>
        <Button type="submit" variant="primary" disabled={busy}>Save member</Button>
      </FormActions>
    </form>
  );
}

/* ---------------------------------------------------------------- one application */

function AcceptPanel({ row, busy, onConfirm, onCancel }) {
  const [draft, setDraft] = useState({ acceptedAt: todayIst(), expiresAt: '', ieteMemberId: row.ieteMemberId || '' });
  const set = (key) => ({ value: draft[key], onChange: (v) => setDraft({ ...draft, [key]: v }) });
  return (
    <>
      <div className="adm-fields adm-fields--3">
        <Field label="Accepted on" type="date" {...set('acceptedAt')} />
        <Field label="Expires on (blank = auto from plan)" type="date" {...set('expiresAt')} />
        <Field label="IETE HQ member ID (optional)" placeholder="e.g. ISF-2026-104" {...set('ieteMemberId')} />
      </div>
      <FormActions onCancel={onCancel}>
        <Button variant="success" icon={Check} disabled={busy} onClick={() => onConfirm(draft)}>Confirm accept</Button>
      </FormActions>
    </>
  );
}

function RejectPanel({ row, busy, onConfirm, onCancel }) {
  const [reason, setReason] = useState(row.app?.rejectionReason || '');
  return (
    <>
      {row.hqStatus === 'accepted' && (
        <p className="adm-warn">Their membership ends now. They also leave EB recruitment and the Executive Board.</p>
      )}
      <Field label="Reason shown to student (optional)" placeholder="e.g. Incomplete form or mismatch in ID card" value={reason} onChange={setReason} />
      <FormActions onCancel={onCancel}>
        <Button variant="danger-solid" icon={X} disabled={busy} onClick={() => onConfirm(reason)}>Confirm reject</Button>
      </FormActions>
    </>
  );
}

/** Everything the student wrote and uploaded. */
function Details({ row, busy, onEdit, onDeleteAadhaar, onClose }) {
  const [showAadhaar, setShowAadhaar] = useState(false);
  const { app } = row;
  const c = row.customer;
  const doubt = yearDoubt(app);
  return (
    <>
      <div className="adm-fields adm-fields--3">
        {[
          ['Name (SSC)', c.sscName || c.name],
          ["Father's name", c.fatherName],
          ['Date of birth', c.dob],
          ['Roll number', c.rollNo],
          ['Year of study today', yearText(row), doubt],
          ['Branch and section', [c.branch, c.section && `Sec ${c.section}`].filter(Boolean).join(' · ')],
          ['Contact number', c.phone],
          ['Personal email', c.email],
          ['Official email', c.officialEmail],
          ['Wing', c.wing],
          ['Plan', app.planName],
          ['Amount and payment', [rupees(app.amount), app.paymentId, ...(app.topups || []).map((t) => `then ${rupees(t.amount)} ${t.paymentId}`)].filter(Boolean).join(' · ')],
          ['Applied on', fmtShortDate(row.appliedAt)],
          ...(c.tshirtSize ? [['T-shirt size', c.tshirtSize]] : []),
          ...(c.formEmail ? [['Google account of the form', c.formEmail]] : []),
          ...(c.otherEmails?.length ? [['Also signs in with', c.otherEmails.join(', ')]] : []),
          ...(app.transactionId ? [['Transaction ID', app.transactionId]] : []),
          ...(app.utr ? [['UTR', app.utr]] : []),
          ...(app.adminNote ? [['Note', app.adminNote]] : []),
          ['Name (Aadhaar)', c.aadharName],
        ].map(([label, val, warning]) => (
          <div key={label}>
            <div className="adm-muted">{label}</div>
            <strong className="adm-wrap">{val || '—'}</strong>
            {warning && <div className="adm-warn">{warning}</div>}
          </div>
        ))}
        <div>
          <div className="adm-muted">Aadhaar number</div>
          <strong>{(showAadhaar && c.aadharNumber) || c.aadharMasked || '—'}</strong>
          {c.aadharNumber && (
            <button type="button" onClick={() => setShowAadhaar(!showAadhaar)} className="adm-link ml-2">{showAadhaar ? 'Hide' : 'Show'}</button>
          )}
        </div>
        <div className="adm-wide">
          <div className="adm-muted">Residential address</div>
          <strong>{c.address || '—'}</strong>
        </div>
        {app.paymentProof && (
          <div className="adm-wide">
            <div className="adm-muted">Payment proof</div>
            <a href={app.paymentProof} target="_blank" rel="noopener noreferrer" className="adm-link">Open in Drive</a>
          </div>
        )}
        {[
          ['passport', 'Passport size photo'],
          ['aadhaarFront', 'Aadhaar front'],
          ['aadhaarBack', 'Aadhaar back'],
        ].map(([slot, label]) => {
          const meta = app.kyc?.[slot];
          return (
            <div key={slot}>
              <div className="adm-card-head mb-1">
                <span className="adm-muted">{label}</span>
                {meta?.webViewLink && (
                  <a href={meta.webViewLink} target="_blank" rel="noopener noreferrer" className="adm-link">Open in Drive</a>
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
                  {slot !== 'passport' && app.aadhaarPurgedAt ? 'Deleted after review'
                    : meta?.webViewLink ? 'Only in Google Drive'
                    : slot === 'aadhaarBack' && app.kyc?.aadhaarFront?.webViewLink ? 'Only one file was sent' : 'No photo uploaded'}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <FormActions onCancel={onClose} cancelLabel="Close">
        {(app.kyc?.aadhaarFront || app.kyc?.aadhaarBack || c.aadharNumber) && (
          <Button variant="danger" icon={Trash2} disabled={busy} onClick={onDeleteAadhaar}>Delete Aadhaar</Button>
        )}
        <Button icon={Pencil} disabled={busy} onClick={onEdit}>Edit details</Button>
      </FormActions>
    </>
  );
}

/** The student paid for a cheaper plan than the one of their year. */
function DuePanel({ row, busy, onSettle, onDone }) {
  const due = dueOfRow(row);
  return (
    <>
      <p>
        They paid {rupees(due.paid)}, but the plan for {due.year} costs {rupees(due.price)}. They can pay the remaining {rupees(due.amount)} in the student portal, which stays locked until then.
      </p>
      <FormActions onCancel={onDone} cancelLabel="Close">
        <Button disabled={busy} onClick={() => onSettle('waive')}>They need not pay it</Button>
        <Button variant="success" icon={Check} disabled={busy} onClick={() => onSettle('paid')}>Paid at the desk</Button>
      </FormActions>
    </>
  );
}

function CertificateEditor({ row, busy, onSave, onDone }) {
  const [draft, setDraft] = useState({
    certificateTitle: row.app?.certificateTitle || row.active?.certificateTitle || '',
    certificateUrl: row.app?.certificateUrl || row.active?.certificateUrl || '',
  });
  const set = (key) => ({ value: draft[key], onChange: (v) => setDraft({ ...draft, [key]: v }) });
  return (
    <>
      <div className="adm-fields">
        <Field label="Title" placeholder="Certificate of Membership" {...set('certificateTitle')} />
        <Field label="Official PDF or Drive link (optional)" type="url" placeholder="https://drive.google.com/..." {...set('certificateUrl')} />
      </div>
      <FormActions onCancel={onDone}>
        <Button variant="primary" disabled={busy} onClick={() => onSave(draft)}>Save certificate</Button>
      </FormActions>
    </>
  );
}

/* ---------------------------------------------------------------- the two screens */

const STATUS = [
  ['pending', 'Payment pending', 'wait'], ['applied', 'New', 'info'], ['in_process', 'In process', 'wait'],
  ['accepted', 'Accepted', 'ok'], ['rejected', 'Rejected', 'bad'], ['cancelled', 'Cancelled', 'bad'],
];
const some = (...ids) => STATUS.filter(([id]) => ids.includes(id));
// The decision is about paid applications: an unpaid one becomes New first
const statusesOf = (row) => choicesFor(row.app, row.isPaid ? STATUS : some('pending', 'applied', 'cancelled'));
const STOPS = 'Their membership stops, and they leave EB recruitment and the Executive Board until you accept them again.';

/** What a student still has to pay after their year was corrected (api/_lib/dues.js). Their portal is locked until then. */
const dueOfRow = (r) => (r.isPaid && r.hqStatus !== 'rejected' && (r.app || r.active).due) || null;

/** They changed to the roll number of a later year, which has a cheaper plan. */
const isLaterYear = ({ customer, rollNoBefore }) => rollYear(rollNoBefore) > 0 && rollYear(customer?.rollNo) > rollYear(rollNoBefore);

const APPLICATION_VIEWS = [
  { id: 'all', label: 'All paid', has: (r) => r.isPaid },
  { id: 'applied', label: 'New', has: (r) => r.isPaid && r.hqStatus === 'applied' },
  { id: 'in_process', label: 'In process', has: (r) => r.isPaid && r.hqStatus === 'in_process' },
  { id: 'accepted', label: 'Accepted', has: (r) => r.hqStatus === 'accepted' },
  { id: 'due', label: 'Extra to pay', has: (r) => Boolean(dueOfRow(r)), alert: true },
  { id: 'rejected', label: 'Rejected', has: (r) => r.hqStatus === 'rejected' },
  { id: 'pending', label: 'Payment pending', has: (r) => r.app.status === 'pending' },
  { id: 'cancelled', label: 'Cancelled', has: (r) => r.app.status === 'cancelled' },
];

const TITLES = {
  accept: 'Accept membership',
  reject: 'Reject membership',
  details: 'Application',
  edit: 'Edit details',
  cert: 'Membership certificate',
  hqId: 'IETE HQ member ID',
  due: 'Extra payment',
};

const toDelete = (row) => ({ id: row.id, name: row.customer.sscName || row.customer.name || row.id, pending: row.app?.status === 'pending' });
const deleteNote = (rows) =>
  `Everything about ${rows.length === 1 ? 'this membership' : 'these memberships'} is deleted: the application with its ID photos, the active membership, the recruitment form, the interview and all marks.`
  + `${rows.some((r) => r.pending) ? ' If a payment is still pending and gets paid later, it will not show up here.' : ''}`
  + ' Payments stay in Razorpay and are not refunded. If you upload the same sheet of form answers again, they come back.';

/** One row per student: their application, and their active membership once IETE HQ accepted it. */
function memberRows(apps, actives) {
  const map = new Map();
  for (const app of apps) {
    const paid = isPaid(app);
    map.set(app.id, {
      id: app.id,
      app,
      active: null,
      customer: app.customer || {},
      planName: app.planName || '',
      amount: Number(app.amount || 0),
      isPaid: paid,
      hqStatus: paid ? app.hqStatus || 'applied' : app.status,
      cardIssued: Boolean(app.cardIssued),
      ieteMemberId: app.ieteMemberId || '',
      appliedAt: app.appliedAt || app.paidAt || app.createdAt || '',
      acceptedAt: app.acceptedAt || '',
      expiresAt: app.expiresAt || '',
    });
  }
  for (const active of actives) {
    const id = active.applicationId || active.id;
    const row = map.get(id);
    map.set(id, {
      ...(row || { id, app: null, planName: active.planName || '', amount: Number(active.amount || 0), isPaid: true, appliedAt: active.appliedAt || active.createdAt || '' }),
      active,
      customer: { ...active.customer, ...row?.customer },
      hqStatus: 'accepted',
      cardIssued: Boolean(active.cardIssued ?? row?.cardIssued),
      ieteMemberId: active.ieteMemberId || row?.ieteMemberId || '',
      acceptedAt: active.acceptedAt || active.activatedAt || row?.acceptedAt || '',
      expiresAt: active.expiresAt || row?.expiresAt || '',
    });
  }
  return [...map.values()];
}

/**
 * section "applications": everyone who applied: new, in process at IETE HQ, accepted or rejected, and
 * the students who are here twice.
 * section "active": the accepted members, with their cards, certificates and HQ IDs.
 * Interviews are not here: they start with the recruitment form (AdminRecruitment.jsx).
 */
function MembersScreen({ section, place, setPlace, showToast, session }) {
  const { siteData, updateSection } = useSiteData();
  const appStore = useRecords('membership');
  const activeStore = useRecords('active_member');
  const isActive = section === 'active';
  const canEmail = Boolean(session?.canEmail);

  const [busyKey, setBusyKey] = useState('');
  const [progress, setProgress] = useState('');
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const [panel, setPanel] = useState({ id: '', kind: '' });
  const [topCard, setTopCard] = useState(''); // '' | 'import' | 'upload' | 'add'

  const reload = () => {
    appStore.reload();
    activeStore.reload();
  };
  const closePanel = () => setPanel({ id: '', kind: '' });

  const runAction = async (key, fn, okMsg) => {
    setBusyKey(key);
    try {
      const out = await fn();
      const message = typeof okMsg === 'function' ? okMsg(out) : okMsg;
      if (message) showToast(message);
      return out ?? true;
    } catch (err) {
      showToast(err.message, 'error');
      return null;
    } finally {
      setBusyKey('');
    }
  };

  const all = useMemo(() => memberRows(appStore.records || [], activeStore.records || []), [appStore.records, activeStore.records]);
  const applications = useMemo(() => all.filter((r) => r.app), [all]);
  const members = useMemo(() => all.filter((r) => r.active), [all]);
  const found = useMemo(() => findDuplicates(isActive ? [] : all), [all, isActive]);
  const maybeTwice = new Set(found.twice.flatMap((g) => g.items.map((r) => r.id)));
  const paidRolls = useMemo(() => liveRolls(all), [all]);
  const views = [
    ...APPLICATION_VIEWS.map((v) => ({ ...v, count: applications.filter(v.has).length })).filter((v) => v.id !== 'due' || v.count || place.view === 'due'),
    { id: 'duplicates', label: 'Duplicates', count: found.twice.length + found.shared.length, alert: true },
  ];
  const inDuplicates = !isActive && place.view === 'duplicates';
  const current = APPLICATION_VIEWS.find((v) => v.id === place.view) || APPLICATION_VIEWS[0];
  const setView = (view) => {
    setPlace({ tab: place.tab, view });
    setPicked(new Set());
    closePanel();
  };
  const visible = (isActive ? members : applications.filter(current.has))
    .filter((r) => matchesQuery(r, search))
    .sort((a, b) => String(b.appliedAt || b.acceptedAt).localeCompare(String(a.appliedAt || a.acceptedAt)));
  const ticked = visible.filter((r) => picked.has(r.id));

  /* ---------------- Actions */
  const update = (row, patch, okMsg) =>
    runAction(
      row.id,
      async () => {
        await appStore.run('update', { id: row.id, patch });
        activeStore.reload();
      },
      okMsg
    );

  const decide = (row, action, body, okMsg) =>
    runAction(
      row.id,
      async () => {
        const res = await api(`/api/admin?action=${action}`, { method: 'POST', body: { id: row.id, ...body } });
        appStore.replace(res.record);
        activeStore.reload();
        closePanel();
      },
      okMsg
    );

  /** Any status by hand, for one or many. Accept and Reject first ask for the dates or the reason. */
  const setStatus = (rows, to) => {
    if (to === 'accepted' || to === 'rejected') return setPanel({ id: rows[0].id, kind: to === 'accepted' ? 'accept' : 'reject' });
    const name = rows.length === 1 ? toDelete(rows[0]).name : `${rows.length} applications`;
    const words = STATUS.find(([id]) => id === to)[1];
    const members = rows.filter((r) => r.hqStatus === 'accepted').length;
    const stops = to === 'pending' || to === 'cancelled';
    const question = [
      questionBefore(rows.map((r) => r.app), stops ? to : 'paid', { name, ends: members > 0 && STOPS }),
      !stops && members > 0 && `Put ${rows.length === 1 ? name : `${members} member${members === 1 ? '' : 's'}`} back to ${words}? ${STOPS}`,
    ].filter(Boolean).join(' ');
    if (question && !window.confirm(question)) return undefined;
    return runAction(
      rows.length === 1 ? rows[0].id : 'bulk',
      async () => {
        try {
          await sendStatus(appStore.run, rows.map((r) => r.id), to);
        } finally {
          activeStore.reload();
          setPicked(new Set());
          closePanel();
        }
      },
      `${name}: ${words}.`
    );
  };

  const bulk = (action, body, okMsg) =>
    runAction(
      'bulk',
      async () => {
        const res = await api(`/api/admin?action=${action}`, { method: 'POST', body });
        reload();
        setPicked(new Set());
        return res;
      },
      okMsg
    );

  /** A few at a time, so the admin sees how far it is and one slow answer cannot lose the rest. */
  const decideMany = ({ action, did }, ids, options) =>
    runAction(
      'bulk',
      async () => {
        let updated = 0;
        try {
          for (let i = 0; i < ids.length; i += 25) {
            if (ids.length > 25) setProgress(`${i} of ${ids.length} done...`);
            updated += (await api(`/api/admin?action=${action}`, { method: 'POST', body: { ids: ids.slice(i, i + 25), ...options } })).updated;
          }
        } catch (err) {
          throw new Error(`${err.message} ${updated} of ${ids.length} were changed.`);
        } finally {
          setProgress('');
          setPicked(new Set());
          reload();
        }
        return updated;
      },
      (updated) => `${updated} membership${updated === 1 ? ' is' : 's are'} ${did}.${updated < ids.length ? ` ${ids.length - updated} could not be changed.` : ''}`
    );

  const del = useDelete({
    remove: (ids) => appStore.run('delete', { ids }),
    note: deleteNote,
    showToast,
    onDone: () => {
      setPicked(new Set());
      closePanel();
      reload();
    },
  });

  const deleteAadhaar = (row) => {
    const uploaded = row.app.source === 'google_form';
    if (!window.confirm(uploaded
      ? `Remove the Aadhaar number and photo links of ${row.customer.name || row.id} from the website? The photos themselves stay in the Google Drive of the form until you delete them there.`
      : `Permanently delete Aadhaar front & back photos from Google Drive for ${row.customer.name || row.id}? (The masked last 4 digits will be kept.)`)) return;
    runAction(
      row.id,
      async () => {
        const res = await api('/api/admin?action=delete-aadhaar', { method: 'POST', body: { id: row.id } });
        appStore.replace(res.record);
      },
      uploaded ? 'Aadhaar details removed from the website.' : 'Aadhaar photos deleted from Google Drive.'
    );
  };

  const settleDue = (row, how) => {
    const { amount, planName } = dueOfRow(row);
    const name = toDelete(row).name;
    if (!window.confirm(how === 'paid'
      ? `Did you get the ${rupees(amount)} from ${name}? Their membership changes to ${planName} and their student portal opens.`
      : `Let ${name} off the ${rupees(amount)}? They keep the plan they paid for and their student portal opens.`)) return;
    runAction(
      row.id,
      async () => detailsSaved((await api('/api/admin?action=settle-due', { method: 'POST', body: { id: row.id, how } })).record),
      how === 'paid' ? `${name} has paid everything.` : `${name} need not pay more.`
    );
  };

  const detailsSaved = (record) => {
    if (record.kind === 'membership') appStore.replace(record);
    activeStore.reload();
    closePanel();
  };

  const addMember = (form) =>
    runAction(
      'add',
      async () => {
        const send = (more) => api('/api/admin?action=add-member', { method: 'POST', body: { ...form, ...more } });
        let data = await send();
        if (data.ask) {
          if (!window.confirm(data.ask)) return 'cancelled';
          data = await send({ anyway: true });
        }
        appStore.add(data.record);
        if (form.hqStatus === 'accepted') activeStore.reload();
        setTopCard('');
      },
      (out) => out !== 'cancelled' && (form.hqStatus === 'accepted' ? `${form.name} added as an accepted member.` : `${form.name} added.`)
    );

  const applicationsOpen = siteData.aboutConfig?.membershipOpen !== false;
  const toggleApplications = () => {
    updateSection('aboutConfig', (prev) => ({ ...prev, membershipOpen: !applicationsOpen }));
    showToast(applicationsOpen ? 'Membership applications have been stopped.' : 'Membership applications are now open on /membership.');
  };

  const exportCsv = () => {
    if (isActive) {
      const rows = [[
        'Application ID', 'IETE HQ ID', 'Activated On', 'Valid Until',
        'Name', 'Roll number', 'Email', 'Phone', 'Branch', 'Year', 'Plan', 'Card Issued', 'Source',
      ]];
      members.forEach((r) => {
        const c = r.customer;
        rows.push([
          r.id, r.ieteMemberId, r.acceptedAt, r.expiresAt,
          c.sscName || c.name, c.rollNo, c.email, c.phone, c.branch, yearText(r), r.planName,
          r.cardIssued ? 'yes' : 'no', r.active.source || 'hq_accepted',
        ]);
      });
      downloadTextFile('cbit-iete-active-members.csv', toCsv(rows), 'text/csv;charset=utf-8');
      return;
    }
    const rows = [[
      'Email', 'Name of the Student (As per SSC)', 'Official E-mail', 'Roll number', "Father's name (As per SSC)", 'Date of Birth',
      'Residential Address', 'Contact number', 'Year of study', 'Branch', 'Section', 'Photo (Passport Size Drive Link)',
      'Name of the Student (As per Aadhaar card)', 'Aadhaar number', 'Aadhaar Front Photo Link', 'Aadhaar Back Photo Link',
      'Application ID', 'HQ Status', 'HQ Card Issued', 'Payment Status', 'Plan', 'Amount', 'Applied On',
    ]];
    applications.forEach((r) => {
      const a = r.app;
      const c = a.customer || {};
      rows.push([
        c.email, c.sscName || c.name, c.officialEmail, c.rollNo, c.fatherName, c.dob, c.address, c.phone, c.year, c.branch, c.section,
        a.kyc?.passport?.webViewLink, c.aadharName, c.aadharNumber || c.aadharMasked, a.kyc?.aadhaarFront?.webViewLink, a.kyc?.aadhaarBack?.webViewLink,
        a.id, (a.hqStatus || 'applied').replace('_', ' '), r.cardIssued ? 'yes' : 'no', a.status + (a.paymentMode === 'simulator' ? ' (test)' : ''), a.planName, a.amount, a.appliedAt || a.createdAt,
      ]);
    });
    downloadTextFile('cbit-iete-hq-applications.csv', toCsv(rows), 'text/csv;charset=utf-8');
  };

  const loading = appStore.loading || activeStore.loading;
  const error = appStore.error || activeStore.error;

  const list = (
    <>
      {visible.length > 0 && (isActive ? (
        <BulkCards
          rows={visible}
          picked={picked}
          setPicked={setPicked}
          busy={busyKey === 'bulk'}
          onCard={(ids, issued) => bulk('bulk-card-issued', { ids, issued }, (res) => `Marked ID card ${issued ? 'issued' : 'pending'} for ${res.updated} member${res.updated === 1 ? '' : 's'}.`)}
        >
          <StatusTicked count={ticked.filter((r) => r.app).length} choices={some('applied', 'in_process', 'cancelled')} disabled={Boolean(busyKey)} onPick={(to) => setStatus(ticked.filter((r) => r.app), to)} />
          <DeleteTicked rows={ticked.map(toDelete)} onAsk={del.ask} disabled={Boolean(busyKey)} />
        </BulkCards>
      ) : (
        <DecideMany
          key={current.id}
          view={current.id}
          rows={visible}
          picked={picked}
          setPicked={setPicked}
          canEmail={canEmail}
          busy={busyKey === 'bulk' && (progress || 'Saving...')}
          onDecide={decideMany}
        >
          <StatusTicked label="Other status" count={ticked.length} choices={some('applied', 'pending', 'cancelled').filter(([id]) => id !== current.id)} disabled={Boolean(busyKey)} onPick={(to) => setStatus(ticked, to)} />
          <DeleteTicked rows={ticked.map(toDelete)} onAsk={del.ask} disabled={Boolean(busyKey)} />
        </DecideMany>
      ))}
      {del.dialog}

      <SearchBar value={search} onChange={setSearch} placeholder="Search by name, roll number, email, phone or HQ ID" />

      {visible.length === 0 ? (
        <div className="adm-list adm-empty">{loading ? 'Loading...' : 'No students in this view.'}</div>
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
                <th scope="col">ID / Date</th>
                <th scope="col">Student</th>
                <th scope="col">Membership</th>
                <th scope="col">{isActive ? 'Actions' : 'IETE HQ decision'}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const c = row.customer;
                const open = panel.id === row.id ? panel.kind : '';
                const isBusy = busyKey === row.id;
                const button = (kind, label, props) => (
                  <Button size="sm" disabled={isBusy} aria-expanded={open === kind} onClick={() => setPanel(open === kind ? { id: '', kind: '' } : { id: row.id, kind })} {...props}>
                    {label}
                  </Button>
                );
                const pick = row.app && (
                  <StatusSelect name={toDelete(row).name} value={row.hqStatus} choices={statusesOf(row)} disabled={isBusy} onPick={(to) => setStatus([row], to)} />
                );
                return (
                  <React.Fragment key={row.id}>
                    <tr className="adm-row">
                      <td>
                        <Tick id={row.id} picked={picked} setPicked={setPicked} />
                        <div className="adm-id">{row.ieteMemberId || row.id}</div>
                        {row.ieteMemberId && <div className="adm-muted">App: {row.id}</div>}
                        <div className="adm-muted">{isActive ? `Active ${fmtShortDate(row.acceptedAt)}` : `Applied ${fmtShortDate(row.appliedAt)}`}</div>
                        {isActive && row.expiresAt && <div className="adm-muted">Exp {fmtShortDate(row.expiresAt)}</div>}
                      </td>
                      <td>
                        <strong>{c.sscName || c.name || '—'}</strong>
                        <div>{[c.rollNo, [c.branch, yearText(row)].filter(Boolean).join(' '), c.section && `Sec ${c.section}`].filter(Boolean).join(' · ')}</div>
                        {yearDoubt(row.app || row.active) && <div className="adm-warn">{yearDoubt(row.app || row.active)}</div>}
                        {(row.app || row.active).rollNoBefore && (
                          <div className={isLaterYear(row.app || row.active) ? 'adm-warn' : 'adm-muted'}>Changed their roll number on {fmtShortDate((row.app || row.active).rollNoChangedAt)}, before: {(row.app || row.active).rollNoBefore}</div>
                        )}
                        {c.email && <div>{c.email}</div>}
                        {c.phone && <div className="adm-muted">{c.phone}</div>}
                        {c.wing && <div className="adm-muted">Wing: {c.wing}</div>}
                        {!row.isPaid && paidRolls.has(rollOf(c.rollNo)) && <div className="adm-warn">Has a paid application too</div>}
                        {maybeTwice.has(row.id) && <button type="button" className="adm-link" onClick={() => setView('duplicates')}>May be here twice</button>}
                        {row.app?.rejectionReason && row.hqStatus === 'rejected' && <div className="adm-bad">Reason: {row.app.rejectionReason}</div>}
                      </td>
                      <td>
                        <div className="adm-hub-tracks">
                          {isActive ? (
                            <>
                              {row.app ? pick : <div className="adm-badges"><Badge tone="ok" icon={CheckCircle2}>Accepted</Badge></div>}
                              <div className="adm-badges">{row.cardIssued ? <Badge tone="ok" icon={IdCard}>Card issued</Badge> : <Badge>Card pending</Badge>}</div>
                              {row.app && (
                                <label className="adm-check mt-1">
                                  <input
                                    type="checkbox"
                                    checked={row.cardIssued}
                                    disabled={isBusy}
                                    onChange={(e) => update(row, { cardIssued: e.target.checked }, e.target.checked ? 'HQ ID card marked issued.' : 'HQ ID card marked pending.')}
                                  />
                                  HQ card issued
                                </label>
                              )}
                            </>
                          ) : (
                            <>
                              {pick}
                              <div className="adm-badges"><PaymentBadge rec={row.app} /></div>
                              {row.planName && <div className="adm-muted">{row.planName}</div>}
                              {row.amount > 0 && <div className="adm-amount">{rupees(row.amount)}</div>}
                              {row.hqStatus === 'in_process' && row.app.processingAt && <div className="adm-muted">In process since {fmtShortDate(row.app.processingAt)}</div>}
                              {row.hqStatus === 'accepted' && row.acceptedAt && <div className="adm-muted">Accepted {fmtShortDate(row.acceptedAt)}</div>}
                            </>
                          )}
                          {dueOfRow(row) && <div className="adm-warn">{rupees(dueOfRow(row).amount)} extra to pay. Portal locked.</div>}
                        </div>
                      </td>
                      <td>
                        <Actions stack={!isActive}>
                          {!isActive && row.isPaid && row.hqStatus !== 'accepted' && button('accept', 'Accept Membership', { variant: 'success', icon: Check })}
                          {!isActive && row.isPaid && row.hqStatus !== 'in_process' && (
                            <Button size="sm" variant="wait" icon={Hourglass} disabled={isBusy} onClick={() => setStatus([row], 'in_process')}>In Process</Button>
                          )}
                          {!isActive && row.isPaid && row.hqStatus !== 'rejected' && button('reject', 'Reject Membership', { variant: 'danger', icon: X })}
                          {dueOfRow(row) && button('due', 'Extra Payment')}
                          {isActive && row.app && button('cert', 'Certificate')}
                          {isActive && row.app && button('hqId', 'HQ ID')}
                          {!isActive && row.app.status === 'pending' && row.app.razorpayOrderId && (
                            <Button
                              size="sm"
                              icon={CreditCard}
                              disabled={isBusy}
                              onClick={() => runAction(row.id, () => appStore.run('recheck', { id: row.id }), (o) => o?.message || 'Status updated from Razorpay.').then(reload)}
                            >
                              Re-check payment
                            </Button>
                          )}
                          <div className="adm-actions-line">
                            {row.app && button('details', 'Details', { 'aria-label': `Details of ${toDelete(row).name}` })}
                            {button('edit', 'Edit', { 'aria-label': `Edit details of ${toDelete(row).name}` })}
                            <Button size="sm" variant="danger" disabled={isBusy} onClick={() => del.ask([toDelete(row)])} aria-label={`Delete ${toDelete(row).name}`}>Delete</Button>
                          </div>
                        </Actions>
                      </td>
                    </tr>

                    {open && (
                      <tr className="adm-panel-row">
                        <td colSpan={4}>
                          <div className={`adm-panel ${open === 'accept' ? 'adm-panel--ok' : open === 'reject' ? 'adm-panel--bad' : ''}`}>
                            <h3>{TITLES[open]}: {c.sscName || c.name}</h3>
                            {open === 'accept' && (
                              <AcceptPanel row={row} busy={isBusy} onCancel={closePanel} onConfirm={(draft) => decide(row, 'accept-member', draft, `${c.name || row.id}'s membership is accepted.`)} />
                            )}
                            {open === 'reject' && (
                              <RejectPanel row={row} busy={isBusy} onCancel={closePanel} onConfirm={(reason) => decide(row, 'reject-member', { reason }, `${c.name || row.id}'s membership is rejected.`)} />
                            )}
                            {open === 'details' && (
                              <Details
                                row={row}
                                busy={isBusy}
                                onClose={closePanel}
                                onEdit={() => setPanel({ id: row.id, kind: 'edit' })}
                                onDeleteAadhaar={() => deleteAadhaar(row)}
                              />
                            )}
                            {open === 'edit' && (
                              <EditDetails id={row.id} details={membershipDetails(row.app || row.active)} full showToast={showToast} onSaved={detailsSaved} onCancel={closePanel} />
                            )}
                            {open === 'due' && dueOfRow(row) && (
                              <DuePanel row={row} busy={isBusy} onDone={closePanel} onSettle={(how) => settleDue(row, how)} />
                            )}
                            {open === 'cert' && (
                              <CertificateEditor row={row} busy={isBusy} onDone={closePanel} onSave={async (draft) => { if (await update(row, draft, 'Certificate details saved.')) closePanel(); }} />
                            )}
                            {open === 'hqId' && (
                              <HqIdEditor row={row} busy={isBusy} onDone={closePanel} onSave={(ieteMemberId) => update(row, { ieteMemberId }, 'HQ Member ID updated.')} />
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

  return (
    <>
      <PageHeader
        title={isActive ? 'Active Members' : 'Membership Applications'}
        text={isActive
          ? 'Students IETE headquarters accepted. Keep track of their HQ cards, certificates and HQ IDs here.'
          : 'Students who applied for IETE membership. Mark an application In Process when it goes to IETE headquarters. Their answer can take about a month: then accept or reject it here.'}
      >
        <Button icon={RefreshCw} spin={loading} onClick={reload}>Refresh</Button>
        <Button icon={Download} onClick={exportCsv}>Export CSV</Button>
        {isActive
          ? <Button icon={Upload} onClick={() => setTopCard(topCard === 'import' ? '' : 'import')}>Import members</Button>
          : <Button icon={Upload} onClick={() => setTopCard(topCard === 'upload' ? '' : 'upload')}>Upload form answers</Button>}
        <Button icon={UserPlus} onClick={() => setTopCard(topCard === 'add' ? '' : 'add')}>Add member</Button>
      </PageHeader>

      {!isActive && (
        <div className="adm-card adm-hub-ctrl">
          <div className="adm-hub-ctrl-info">
            <div className="adm-hub-ctrl-title">
              <strong>Applications</strong>
              {applicationsOpen ? <Badge tone="ok" icon={CheckCircle2}>Receiving</Badge> : <Badge tone="bad" icon={XCircle}>Stopped</Badge>}
            </div>
            <span className="adm-muted">
              {applicationsOpen ? 'Students can apply & upload KYC on /membership.' : 'New applications & KYC uploads are paused.'}
            </span>
          </div>
          <Button size="sm" variant={applicationsOpen ? 'danger' : 'success'} icon={applicationsOpen ? XCircle : CheckCircle2} onClick={toggleApplications}>
            {applicationsOpen ? 'Stop applications' : 'Receive applications'}
          </Button>
        </div>
      )}

      {topCard === 'import' && (
        <FormUpload kind="members" showToast={showToast} onClose={() => setTopCard('')} onDone={() => { setTopCard(''); reload(); }} />
      )}
      {topCard === 'upload' && (
        <FormUpload kind="membership" showToast={showToast} onClose={() => setTopCard('')} onDone={() => { setTopCard(''); reload(); }} />
      )}
      {topCard === 'add' && <AddMember accepted={isActive} busy={busyKey === 'add'} onSave={addMember} onClose={() => setTopCard('')} />}

      {!isActive && (
        <Tabs items={views} value={inDuplicates ? 'duplicates' : current.id} onChange={setView} label="Membership decision" />
      )}
      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
      {inDuplicates ? <Duplicates found={found} loading={loading} showToast={showToast} onChanged={reload} /> : list}
    </>
  );
}

export const ApplicationsAdmin = (props) => <MembersScreen {...props} section="applications" />;
export const ActiveMembersAdmin = (props) => <MembersScreen {...props} section="active" />;
