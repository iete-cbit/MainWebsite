import React, { useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, Download, Hourglass, RefreshCw, Search, Upload, UserPlus, Users, X, XCircle } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { downloadTextFile } from '../../utils/cmsExport';
import { rollOf } from '../../utils/duplicates';
import { Badge, Button, Field, FormActions, PageHeader, PickBar, PickList, Steps, Tabs, Task } from './AdminUI';
import ApplicationRow from './ApplicationRow';
import { DeleteTicked } from './DeleteRecords';
import Duplicates, { findDuplicates, liveRolls } from './Duplicates';
import FormUpload from './FormUpload';
import { ListTools, NothingFound, useArrange } from './ListTools';
import { memberFields } from './memberFields';
import { AddMember } from './MemberParts';
import { StatusTicked } from './Status';
import { studentWords, toCsv, todayIst } from './memberHelpers';
import { dueOfRow, some, toDelete, useMembers } from './useMembers';

/** Every list there is, and the step it belongs to. The open one is kept in the address. */
const LISTS = [
  { id: 'applied', step: 'applied', label: 'New', has: (r) => r.isPaid && r.hqStatus === 'applied' },
  { id: 'in_process', step: 'in_process', label: 'In process', has: (r) => r.isPaid && r.hqStatus === 'in_process' },
  { id: 'accepted', step: 'accepted', label: 'Accepted', has: (r) => r.hqStatus === 'accepted' },
  { id: 'rejected', step: 'accepted', label: 'Rejected', has: (r) => r.hqStatus === 'rejected' },
  { id: 'all', step: 'all', label: 'All', has: () => true },
  { id: 'paid', step: 'all', label: 'Paid', has: (r) => r.isPaid },
  { id: 'due', step: 'all', label: 'Extra to pay', has: (r) => Boolean(dueOfRow(r)), alert: true },
  { id: 'pending', step: 'all', label: 'Payment pending', has: (r) => r.app.status === 'pending' },
  { id: 'cancelled', step: 'all', label: 'Cancelled', has: (r) => r.app.status === 'cancelled' },
  { id: 'duplicates', step: 'all', label: 'Duplicates', alert: true },
];

/** What the admin does in this list, said next to "Select all". */
const HINTS = {
  applied: 'Sent some to IETE HQ? Tick them and press In process.',
  in_process: 'HQ answered? Tick the students and press Accept or Reject.',
};
const EMPTY = {
  applied: 'No new applications.',
  in_process: 'Nobody is waiting for an answer from IETE HQ.',
  accepted: 'Nobody is accepted yet.',
  rejected: 'Nobody was rejected.',
  all: 'No applications yet.',
};

const DECISIONS = [
  { to: 'in_process', action: 'process-members', name: 'In process', icon: Hourglass, variant: 'wait', confirm: 'Put in process', solid: 'wait', did: 'in process' },
  { to: 'accepted', action: 'bulk-accept-members', name: 'Accept', icon: Check, variant: 'success', confirm: 'Accept', solid: 'success', did: 'accepted' },
  { to: 'rejected', action: 'bulk-reject-members', name: 'Reject', icon: X, variant: 'danger', confirm: 'Reject', solid: 'danger-solid', did: 'rejected' },
];
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The bar for the ticked students: one decision for all of them, another status, or deleting. A decision
 * is asked about in the place of the buttons. Whoever has not paid has nothing to decide.
 */
function TickedStudents({ list, ticked, store, canEmail }) {
  const { setPicked, setStatus, decideMany, progress } = store;
  const busy = Boolean(store.busyKey);
  const [open, setOpen] = useState('');
  const [acceptedAt, setAcceptedAt] = useState(todayIst());
  const [expiresAt, setExpiresAt] = useState('');
  const [reason, setReason] = useState('');
  const [sendEmails, setSendEmails] = useState(Boolean(canEmail));

  const targets = (to) => ticked.filter((r) => r.isPaid && r.hqStatus !== to);
  const shown = list === 'pending' || list === 'cancelled' ? [] : DECISIONS.filter((d) => d.to !== list);
  const chosen = shown.find((d) => d.to === open);
  const rows = chosen ? targets(open) : [];
  const n = rows.length;
  const members = rows.filter((r) => r.hqStatus === 'accepted').length;
  const confirm = async () => {
    const options = { in_process: {}, accepted: { acceptedAt, expiresAt, sendEmails }, rejected: { reason, sendEmails } }[open];
    if (await decideMany(chosen, rows.map((r) => r.id), options)) setOpen('');
  };

  return (
    <PickBar
      count={ticked.length}
      onClear={() => setPicked(new Set())}
      instead={n > 0 && (
        <div className={`adm-panel ${open === 'accepted' ? 'adm-panel--ok' : open === 'rejected' ? 'adm-panel--bad' : ''}`}>
          <h3>{{ in_process: `Put ${count(n, 'application')} in process`, accepted: `Accept ${count(n, 'membership')}`, rejected: `Reject ${count(n, 'membership')}` }[open]}</h3>
          {open !== 'accepted' && members > 0 && (
            <p className="adm-warn">{members} of them {members === 1 ? 'is a member' : 'are members'} now. Their membership stops, and they leave EB recruitment and the Executive Board until you accept them again.</p>
          )}
          {open === 'in_process' && <p>They stay pending until IETE HQ answers. No email is sent.</p>}
          {open === 'accepted' && (
            <div className="adm-fields">
              <Field label="Accepted on" type="date" max={todayIst()} value={acceptedAt} onChange={setAcceptedAt} />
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
            <Button variant={chosen.solid} icon={chosen.icon} disabled={busy} onClick={confirm}>{busy ? progress || 'Saving...' : `${chosen.confirm} ${n}`}</Button>
          </FormActions>
        </div>
      )}
    >
      {shown.map((d) => (
        <Button key={d.to} size="sm" variant={d.variant} icon={d.icon} disabled={!targets(d.to).length || busy} onClick={() => setOpen(d.to)}>
          {d.name} ({targets(d.to).length})
        </Button>
      ))}
      <StatusTicked label="Other status" count={ticked.length} choices={some('applied', 'pending', 'cancelled').filter(([id]) => id !== list)} disabled={busy} onPick={(to) => setStatus(ticked, to)} />
      <DeleteTicked rows={ticked.map(toDelete)} onAsk={store.ask} disabled={busy} />
    </PickBar>
  );
}

/**
 * Membership applications in the order of the work: new ones go to IETE HQ, wait there, and are then
 * accepted or rejected. "All applications" is for finding anyone, unpaid ones, and students who are
 * here twice. Interviews are not here: they start with the recruitment form (AdminRecruitment.jsx).
 */
export function ApplicationsAdmin({ place, setPlace, showToast, session }) {
  const { siteData, updateSection } = useSiteData();
  const store = useMembers({ showToast });
  const { rows, loading, error, reload, busyKey, picked, setPicked, fresh } = store;
  const arrange = useArrange({ onFilter: () => setPicked(new Set()) });
  const [extra, setExtra] = useState(''); // '' | 'upload' | 'add'

  const list = LISTS.find((l) => l.id === place.view) || LISTS[0];
  const { step } = list;
  const goTo = (view) => view !== list.id && setPlace({ tab: 'members', view }, true);
  // Also with Back and Forward in the browser
  useEffect(() => {
    fresh();
    setExtra('');
  }, [list.id]);

  const applications = useMemo(
    () => rows.filter((r) => r.app).sort((a, b) => String(b.appliedAt || b.acceptedAt).localeCompare(String(a.appliedAt || a.acceptedAt))),
    [rows]
  );
  const found = useMemo(() => findDuplicates(rows), [rows]);
  const maybeTwice = useMemo(() => new Set(found.twice.flatMap((g) => g.items.map((r) => r.id))), [found]);
  const paidRolls = useMemo(() => liveRolls(rows), [rows]);
  const total = Object.fromEntries(LISTS.map((l) => [l.id, l.has ? applications.filter(l.has).length : found.twice.length + found.shared.length]));

  const tools = arrange({ rows: list.has ? applications.filter(list.has) : [], fields: memberFields, searchOf: studentWords });
  const visible = tools.rows;
  const elsewhere = visible.length || !tools.isArranged ? 0 : applications.filter(tools.has).length;
  const ticked = visible.filter((r) => picked.has(r.id));
  const tabs = LISTS.filter((l) => l.step === step && (l.id !== 'due' || total.due || list.id === 'due')).map((l) => ({ ...l, count: total[l.id] }));
  const toCheck = total.duplicates + total.due;

  const isOpen = siteData.aboutConfig?.membershipOpen !== false;
  const toggleApplications = () => {
    updateSection('aboutConfig', (prev) => ({ ...prev, membershipOpen: !isOpen }));
    showToast(isOpen ? 'Membership applications have been stopped.' : 'Membership applications are now open on /membership.');
  };

  const exportCsv = () => {
    const lines = [[
      'Email', 'Name of the Student (As per SSC)', 'Official E-mail', 'Roll number', "Father's name (As per SSC)", 'Date of Birth',
      'Residential Address', 'Contact number', 'Year of study', 'Branch', 'Section', 'Photo (Passport Size Drive Link)',
      'Name of the Student (As per Aadhaar card)', 'Aadhaar number', 'Aadhaar Front Photo Link', 'Aadhaar Back Photo Link',
      'Application ID', 'HQ Status', 'HQ Card Issued', 'Payment Status', 'Plan', 'Amount', 'Applied On',
    ]];
    rows.filter((r) => r.app).forEach((r) => {
      const a = r.app;
      const c = a.customer || {};
      lines.push([
        c.email, c.sscName || c.name, c.officialEmail, c.rollNo, c.fatherName, c.dob, c.address, c.phone, c.year, c.branch, c.section,
        a.kyc?.passport?.webViewLink, c.aadharName, c.aadharNumber || c.aadharMasked, a.kyc?.aadhaarFront?.webViewLink, a.kyc?.aadhaarBack?.webViewLink,
        a.id, (a.hqStatus || 'applied').replace('_', ' '), r.cardIssued ? 'yes' : 'no', a.status + (a.paymentMode === 'simulator' ? ' (test)' : ''), a.planName, a.amount, a.appliedAt || a.createdAt,
      ]);
    });
    downloadTextFile('cbit-iete-hq-applications.csv', toCsv(lines), 'text/csv;charset=utf-8');
  };

  return (
    <>
      <PageHeader title="Membership Applications" text="Go through steps 1 to 3. IETE headquarters can take about a month to answer.">
        <Button icon={RefreshCw} spin={loading} onClick={reload}>Refresh</Button>
        <Button icon={Download} onClick={exportCsv}>Export CSV</Button>
      </PageHeader>

      <Steps
        items={[
          { id: 'applied', label: 'New', alert: total.applied > 0, note: total.applied ? `${total.applied} to send to IETE HQ` : 'Nobody new' },
          { id: 'in_process', label: 'In process', note: total.in_process ? `${total.in_process} waiting for HQ` : 'Nobody waits' },
          { id: 'accepted', label: 'Decided', note: `${total.accepted} accepted, ${total.rejected} rejected` },
          { id: 'all', label: 'All applications', icon: Users, alert: toCheck > 0, note: toCheck ? `${toCheck} to check` : `${total.all} in all` },
        ]}
        value={step}
        onChange={goTo}
      />

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

      {step === 'applied' && (
        <div className="adm-card">
          <Task
            title="Applications on the website"
            badge={isOpen ? <Badge tone="ok" icon={CheckCircle2}>Receiving</Badge> : <Badge tone="bad" icon={XCircle}>Stopped</Badge>}
            text={isOpen ? 'Students apply and pay on the Membership page. Then they appear below.' : 'Nobody can apply on the Membership page now.'}
          >
            <Button variant={isOpen ? 'danger' : 'success'} icon={isOpen ? XCircle : CheckCircle2} onClick={toggleApplications}>
              {isOpen ? 'Stop applications' : 'Receive applications'}
            </Button>
          </Task>
          <Task title="Add students yourself" text="One who paid offline, or a whole Excel sheet of form answers.">
            <Button icon={UserPlus} aria-expanded={extra === 'add'} onClick={() => setExtra(extra === 'add' ? '' : 'add')}>Add member</Button>
            <Button icon={Upload} aria-expanded={extra === 'upload'} onClick={() => setExtra(extra === 'upload' ? '' : 'upload')}>Upload form answers</Button>
          </Task>
        </div>
      )}
      {extra === 'upload' && (
        <FormUpload kind="membership" showToast={showToast} onClose={() => setExtra('')} onDone={() => { setExtra(''); reload(); }} />
      )}
      {extra === 'add' && <AddMember busy={busyKey === 'add'} onSave={(form) => store.addMember(form, () => setExtra(''))} onClose={() => setExtra('')} />}

      {tabs.length > 1 && <Tabs items={tabs} value={list.id} onChange={goTo} label="Show applications" />}

      {list.id === 'duplicates' ? (
        <Duplicates found={found} loading={loading} showToast={showToast} onChanged={reload} />
      ) : (
        <>
          <ListTools tools={tools} placeholder="Search by name, roll number, email, phone or HQ ID" usual="Newest first" />
          {visible.length === 0 && tools.isArranged && !loading ? (
            <NothingFound>
              {elsewhere > 0 && <Button size="sm" icon={Search} onClick={() => goTo('all')}>Look in all applications ({elsewhere})</Button>}
            </NothingFound>
          ) : visible.length === 0 ? (
            <div className="adm-list adm-empty"><p>{loading ? 'Loading...' : EMPTY[list.id] || 'Nobody is in this list.'}</p></div>
          ) : (
            <PickList ids={visible.map((r) => r.id)} picked={picked} setPicked={setPicked} hint={HINTS[list.id]}>
              {visible.map((row) => (
                <ApplicationRow
                  key={row.id}
                  row={row}
                  store={store}
                  start={list.id === 'due' ? 'due' : 'details'}
                  isTwice={maybeTwice.has(row.id)}
                  hasPaid={!row.isPaid && paidRolls.has(rollOf(row.customer.rollNo))}
                  onCompare={() => goTo('duplicates')}
                  showToast={showToast}
                />
              ))}
            </PickList>
          )}
          {ticked.length > 0 && <TickedStudents key={list.id} list={list.id} ticked={ticked} store={store} canEmail={Boolean(session?.canEmail)} />}
        </>
      )}
      {store.dialog}
    </>
  );
}
