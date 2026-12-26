import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileText,
  FlaskConical,
  Hourglass,
  IdCard,
  Mail,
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
import { formOf, parseCells, readSheetFile } from '../../utils/formUpload';
import { toIstMoment } from '../../utils/sheetDates';
import { useSiteData } from '../../context/SiteDataContext';
import { currentStudyYear, yearName } from '../../utils/recruitment';
import { STUDY_YEARS } from '../../utils/pricing';
import { Actions, Badge, BulkBar, Button, Field, FileButton, FormActions, PageHeader, SearchBar, Tabs, Tick } from './AdminUI';
import { isPaid, useRecords } from './AdminRecords';
import { DeleteTicked, useDelete } from './DeleteRecords';
import FormUpload from './FormUpload';
import { fmtShortDate, todayIst, toCsv, rupees, matchesQuery } from './memberHelpers';

/* ---------------------------------------------------------------- spreadsheets */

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

function mapHeaderKey(raw) {
  const key = String(raw || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.includes(key)) return field;
  }
  return null;
}

/** `table`: rows of cells, with or without a row of column names. */
function parseMemberSheet(table) {
  if (!table.length) return { rows: [], validCount: 0, invalidCount: 0 };
  const mappedHeaders = table[0].map(mapHeaderKey);
  const hasHeader = mappedHeaders.some((h) => h === 'name' || h === 'rollNo');
  // Its students are not accepted yet, and its columns are in another order
  if (!hasHeader && formOf(table[0])) return { rows: [], validCount: 0, invalidCount: 0, isForm: true };

  const fallbackOrder = ['name', 'rollNo', 'email', 'phone', 'branch', 'year', 'ieteMemberId', 'acceptedAt', 'expiresAt'];
  const colMap = hasHeader ? mappedHeaders : fallbackOrder;
  const excelDate = toIstMoment([]);

  const rows = table.slice(hasHeader ? 1 : 0).map((cols, idx) => {
    const obj = { _rowNum: idx + (hasHeader ? 2 : 1) };
    colMap.forEach((field, ci) => {
      if (field && cols[ci] !== undefined && cols[ci] !== '') obj[field] = cols[ci];
    });
    for (const key of ['acceptedAt', 'expiresAt']) {
      if (/^\d{5}(\.\d+)?$/.test(obj[key])) obj[key] = excelDate(obj[key]).date;
    }
    obj._valid = Boolean(obj.name && obj.rollNo);
    return obj;
  });

  const validCount = rows.filter((r) => r._valid).length;
  return { rows, validCount, invalidCount: rows.length - validCount };
}

/* ---------------------------------------------------------------- small parts */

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
 * Unpaid ones can only be deleted (`children`), and only when they are ticked.
 */
function DecideMany({ view, rows, picked, setPicked, canEmail, busy, onDecide, children }) {
  const [open, setOpen] = useState('');
  const [acceptedAt, setAcceptedAt] = useState(todayIst());
  const [expiresAt, setExpiresAt] = useState('');
  const [reason, setReason] = useState('');
  const [sendEmails, setSendEmails] = useState(Boolean(canEmail));

  const unpaid = view === 'pending' || view === 'cancelled';
  const ticked = rows.filter((r) => picked.has(r.id));
  const from = ticked.length ? ticked : view === 'all' ? rows.filter(waiting) : rows;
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
    ? 'Tick applications to delete them'
    : view === 'all'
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
    <BulkBar {...{ rows, picked, setPicked }} hint="Tick members to mark their HQ cards or delete them">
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

function ImportMembers({ showToast, onDone, onClose }) {
  const [text, setText] = useState('');
  const [importing, setImporting] = useState(false);
  const sheet = useMemo(() => parseMemberSheet(parseCells(text)), [text]);

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    readSheetFile(file).then((table) => setText(toCsv(table)), (err) => showToast(err.message, 'error'));
  };

  const run = async () => {
    const rows = sheet.rows.filter((r) => r._valid).map(({ _rowNum, _valid, ...rest }) => rest);
    setImporting(true);
    try {
      const total = { imported: 0, updated: 0, skipped: 0 };
      for (let i = 0; i < rows.length; i += 100) {
        const res = await api('/api/admin?action=import-active-members', { method: 'POST', body: { rows: rows.slice(i, i + 100) } });
        for (const key of Object.keys(total)) total[key] += res[key] || 0;
      }
      showToast(`Imported ${total.imported} new, updated ${total.updated}${total.skipped ? `, skipped ${total.skipped}` : ''}.`);
      onDone();
    } catch (err) {
      showToast(err.message, 'error');
      setImporting(false);
    }
  };

  return (
    <div className="adm-card adm-card--edit">
      <div className="adm-card-head">
        <h3>Import active members</h3>
        <Button size="icon" icon={X} aria-label="Close" title="Close" onClick={onClose} />
      </div>
      <p className="adm-head-text">
        For students IETE HQ has already accepted. Upload an <strong>.xlsx</strong> or <strong>.csv</strong> file from Excel or Google Sheets, or paste rows below. Only{' '}
        <strong>Name</strong> and <strong>Roll No.</strong> are required. Year is the year they are in today.
      </p>
      <Field
        label="Rows from your spreadsheet"
        rows={5}
        value={text}
        onChange={setText}
        placeholder={'name,rollNo,email,phone,branch,year,ieteMemberId,acceptedAt,expiresAt\nSai Charan,160123735042,sai@cbit.ac.in,9876543210,ECE,3rd Year,ISF-2026-001,2026-02-15,2028-02-15'}
      />
      {sheet.isForm && <p className="adm-warn" role="alert">This is a Google Form. Upload it under Membership applications or EB recruitment.</p>}
      {sheet.rows.length > 0 && (
        <div className="text-xs font-semibold">
          <span className="adm-ok">{sheet.validCount} ready</span>
          {sheet.invalidCount > 0 && <span className="adm-bad"> · {sheet.invalidCount} skipped (missing Name or Roll No.)</span>}
        </div>
      )}
      <FormActions onCancel={onClose}>
        <Button icon={Download} onClick={() => downloadTextFile('iete-active-members-template.csv', MEMBER_CSV_TEMPLATE, 'text/csv;charset=utf-8')}>
          Template
        </Button>
        <FileButton icon={Upload} accept=".xlsx,.csv,.tsv,.txt" onChange={handleFile}>Choose file</FileButton>
        <Button variant="primary" disabled={importing || sheet.validCount === 0} onClick={run}>
          {importing ? 'Importing...' : `Import ${sheet.validCount || ''}`}
        </Button>
      </FormActions>
    </div>
  );
}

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
        <Field label="Roll No" required {...set('rollNo')} />
        <Field label="Year of study today" required options={[['', 'Choose'], ...STUDY_YEARS.map((y) => [y, y])]} {...set('year')} />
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
        <Field label="Note" wide placeholder="e.g. paid cash 12 Jan" {...set('note')} />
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
function Details({ row, busy, onYear, onEmail, onDeleteAadhaar, onClose }) {
  const [showAadhaar, setShowAadhaar] = useState(false);
  const { app } = row;
  const c = row.customer;
  const year = currentStudyYear(app);
  return (
    <>
      <div className="adm-fields adm-fields--3">
        {[
          ['Name (SSC)', c.sscName || c.name],
          ["Father's name", c.fatherName],
          ['Date of birth', c.dob],
          ['Roll number', c.rollNo],
          ['Branch and section', [c.branch, c.section && `Sec ${c.section}`].filter(Boolean).join(' · ')],
          ['Contact number', c.phone],
          ['Personal email', c.email],
          ['Official email', c.officialEmail],
          ['Wing', c.wing],
          ['Plan', app.planName],
          ['Amount and payment', [rupees(app.amount), app.paymentId].filter(Boolean).join(' · ')],
          ['Applied on', fmtShortDate(row.appliedAt)],
          ...(c.tshirtSize ? [['T-shirt size', c.tshirtSize]] : []),
          ...(c.formEmail ? [['Google account of the form', c.formEmail]] : []),
          ...(app.transactionId ? [['Transaction ID', app.transactionId]] : []),
          ...(app.utr ? [['UTR', app.utr]] : []),
          ...(app.adminNote ? [['Note', app.adminNote]] : []),
          ['Name (Aadhaar)', c.aadharName],
        ].map(([label, val]) => (
          <div key={label}>
            <div className="adm-muted">{label}</div>
            <strong className="adm-wrap">{val || '—'}</strong>
          </div>
        ))}
        <div>
          <div className="adm-muted">Aadhaar number</div>
          <strong>{(showAadhaar && c.aadharNumber) || c.aadharMasked || '—'}</strong>
          {c.aadharNumber && (
            <button type="button" onClick={() => setShowAadhaar(!showAadhaar)} className="adm-link ml-2">{showAadhaar ? 'Hide' : 'Show'}</button>
          )}
        </div>
        <Field
          label="Year of study today"
          options={[...(year ? [] : [['', 'Not known']]), ...STUDY_YEARS.map((y) => [y, y]), ...(year > 4 ? [[yearName(year), 'Finished']] : [])]}
          value={yearName(year)}
          disabled={busy}
          onChange={onYear}
          note="Moves up by itself every 1 July."
        />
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
        <Button icon={Mail} disabled={busy} onClick={onEmail}>Change email</Button>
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

const APPLICATION_VIEWS = [
  { id: 'all', label: 'All paid', has: (r) => r.isPaid },
  { id: 'applied', label: 'New', has: (r) => r.isPaid && r.hqStatus === 'applied' },
  { id: 'in_process', label: 'In process', has: (r) => r.isPaid && r.hqStatus === 'in_process' },
  { id: 'accepted', label: 'Accepted', has: (r) => r.hqStatus === 'accepted' },
  { id: 'rejected', label: 'Rejected', has: (r) => r.hqStatus === 'rejected' },
  { id: 'pending', label: 'Payment pending', has: (r) => r.app.status === 'pending' },
  { id: 'cancelled', label: 'Cancelled', has: (r) => r.app.status === 'cancelled' },
];

const TITLES = {
  accept: 'Accept membership',
  reject: 'Reject membership',
  details: 'Application',
  cert: 'Membership certificate',
  hqId: 'IETE HQ member ID',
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
 * section "applications": everyone who applied: new, in process at IETE HQ, accepted or rejected.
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
      if (okMsg) showToast(typeof okMsg === 'function' ? okMsg(out) : okMsg);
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
  const views = APPLICATION_VIEWS.map((v) => ({ ...v, count: applications.filter(v.has).length }));
  const current = APPLICATION_VIEWS.find((v) => v.id === place.view) || APPLICATION_VIEWS[0];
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

  const markInProcess = (row) => {
    const { name } = row.customer;
    if (row.hqStatus === 'accepted' && !window.confirm(`Put ${name || row.id} back in process? Their membership stops, and they leave EB recruitment and the Executive Board until you accept them again.`)) return;
    runAction(
      row.id,
      async () => {
        const res = await api('/api/admin?action=process-members', { method: 'POST', body: { ids: [row.id] } });
        appStore.replace(res.records[0]);
        activeStore.reload();
        closePanel();
      },
      `${name || row.id}'s membership is in process.`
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

  const changeEmail = (row) => {
    const before = row.customer.email || '';
    const next = window.prompt('Email for this student. They sign in with it, and it changes everywhere in one step.', before);
    if (next === null || !next.trim() || next.trim().toLowerCase() === before.toLowerCase()) return;
    update(row, { contactEmail: next.trim() }, 'Email changed everywhere.');
  };

  const addMember = (form) =>
    runAction(
      'add',
      async () => {
        const data = await api('/api/admin?action=add-member', { method: 'POST', body: form });
        appStore.add(data.record);
        if (form.hqStatus === 'accepted') activeStore.reload();
        setTopCard('');
      },
      form.hqStatus === 'accepted' ? `${form.name} added as an accepted member.` : `${form.name} added.`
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
        <ImportMembers showToast={showToast} onClose={() => setTopCard('')} onDone={() => { setTopCard(''); reload(); }} />
      )}
      {topCard === 'upload' && (
        <FormUpload kind="membership" showToast={showToast} onClose={() => setTopCard('')} onDone={() => { setTopCard(''); reload(); }} />
      )}
      {topCard === 'add' && <AddMember accepted={isActive} busy={busyKey === 'add'} onSave={addMember} onClose={() => setTopCard('')} />}

      {!isActive && (
        <Tabs items={views} value={current.id} onChange={(view) => { setPlace({ tab: place.tab, view }); setPicked(new Set()); closePanel(); }} label="Membership decision" />
      )}

      {visible.length > 0 && (isActive ? (
        <BulkCards
          rows={visible}
          picked={picked}
          setPicked={setPicked}
          busy={busyKey === 'bulk'}
          onCard={(ids, issued) => bulk('bulk-card-issued', { ids, issued }, (res) => `Marked ID card ${issued ? 'issued' : 'pending'} for ${res.updated} member${res.updated === 1 ? '' : 's'}.`)}
        >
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
          <DeleteTicked rows={ticked.map(toDelete)} onAsk={del.ask} disabled={Boolean(busyKey)} />
        </DecideMany>
      ))}
      {del.dialog}

      <SearchBar value={search} onChange={setSearch} placeholder="Search by name, roll number, email, phone or HQ ID" />

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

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
                <th scope="col">{isActive ? 'HQ card' : 'Membership'}</th>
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
                        {c.email && <div>{c.email}</div>}
                        {c.phone && <div className="adm-muted">{c.phone}</div>}
                        {c.wing && <div className="adm-muted">Wing: {c.wing}</div>}
                        {row.app?.rejectionReason && row.hqStatus === 'rejected' && <div className="adm-bad">Reason: {row.app.rejectionReason}</div>}
                      </td>
                      <td>
                        <div className="adm-hub-tracks">
                          {isActive ? (
                            <>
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
                              <div className="adm-badges">
                                {row.hqStatus === 'accepted' && <Badge tone="ok" icon={CheckCircle2}>Accepted</Badge>}
                                {row.hqStatus === 'rejected' && <Badge tone="bad" icon={XCircle}>Rejected</Badge>}
                                {row.isPaid && row.hqStatus === 'applied' && <Badge tone="info">New</Badge>}
                                {row.isPaid && row.hqStatus === 'in_process' && <Badge tone="wait" icon={Hourglass}>In process</Badge>}
                                <PaymentBadge rec={row.app} />
                              </div>
                              {row.planName && <div className="adm-muted">{row.planName}</div>}
                              {row.amount > 0 && <div className="adm-amount">{rupees(row.amount)}</div>}
                              {row.hqStatus === 'in_process' && row.app.processingAt && <div className="adm-muted">In process since {fmtShortDate(row.app.processingAt)}</div>}
                              {row.hqStatus === 'accepted' && row.acceptedAt && <div className="adm-muted">Accepted {fmtShortDate(row.acceptedAt)}</div>}
                            </>
                          )}
                        </div>
                      </td>
                      <td>
                        <Actions stack={!isActive}>
                          {!isActive && row.isPaid && row.hqStatus !== 'accepted' && button('accept', 'Accept Membership', { variant: 'success', icon: Check })}
                          {!isActive && row.isPaid && row.hqStatus !== 'in_process' && (
                            <Button size="sm" variant="wait" icon={Hourglass} disabled={isBusy} onClick={() => markInProcess(row)}>In Process</Button>
                          )}
                          {!isActive && row.isPaid && row.hqStatus !== 'rejected' && button('reject', 'Reject Membership', { variant: 'danger', icon: X })}
                          {isActive && row.app && button('cert', 'Certificate')}
                          {isActive && row.app && button('hqId', 'HQ ID')}
                          {!isActive && row.app.status === 'pending' && (
                            <>
                              {row.app.razorpayOrderId && (
                                <Button
                                  size="sm"
                                  icon={CreditCard}
                                  disabled={isBusy}
                                  onClick={() => runAction(row.id, () => appStore.run('recheck', { id: row.id }), (o) => o?.message || 'Status updated from Razorpay.').then(reload)}
                                >
                                  Re-check payment
                                </Button>
                              )}
                              <Button size="sm" variant="danger" icon={X} disabled={isBusy} onClick={() => update(row, { status: 'cancelled' }, 'Marked cancelled.')}>Cancel</Button>
                            </>
                          )}
                          {row.app && button('details', 'View details', { icon: FileText, className: 'adm-half' })}
                          <Button className="adm-half" size="sm" variant="danger" icon={Trash2} disabled={isBusy} onClick={() => del.ask([toDelete(row)])} aria-label={`Delete ${toDelete(row).name}`}>Delete</Button>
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
                                onEmail={() => changeEmail(row)}
                                onDeleteAadhaar={() => deleteAadhaar(row)}
                                onYear={(studyYear) => studyYear && update(row, { studyYear }, `${c.name || row.id} is now in ${studyYear}.`)}
                              />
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
}

export const ApplicationsAdmin = (props) => <MembersScreen {...props} section="applications" />;
export const ActiveMembersAdmin = (props) => <MembersScreen {...props} section="active" />;
