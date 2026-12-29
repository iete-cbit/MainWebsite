import React from 'react';
import { Check, CheckCircle2, CreditCard, FlaskConical, Hourglass, IdCard, X } from 'lucide-react';
import { membershipDetails } from '../../utils/duplicates';
import { yearDoubt } from '../../utils/studyYear';
import { Badge, Button, OpenHead, PickRow, Tabs } from './AdminUI';
import EditDetails from './EditDetails';
import { AcceptPanel, CardEditor, CertificateEditor, Details, DuePanel, RejectPanel, yearText } from './MemberParts';
import { StatusSelect } from './Status';
import { fmtShortDate, rupees } from './memberHelpers';
import { dueOfRow, isLaterYear, statusesOf, toDelete } from './useMembers';

/**
 * One student in Admin → Membership applications and Active members: a short line, and everything else
 * behind "Open".
 */

/** The IETE HQ decisions somebody can still get, or a new look at an unpaid online payment. */
function Decide({ row, kind, isBusy, open, store }) {
  if (!row.isPaid) {
    return row.app.status === 'pending' && row.app.razorpayOrderId ? (
      <div className="adm-person-do">
        <Button size="sm" icon={CreditCard} disabled={isBusy} onClick={() => store.recheck(row)}>Re-check payment</Button>
      </div>
    ) : null;
  }
  const { hqStatus } = row;
  return (
    <div className="adm-person-do" role="group" aria-label="IETE HQ decision">
      {hqStatus !== 'in_process' && <Button size="sm" variant="wait" icon={Hourglass} disabled={isBusy} onClick={() => store.setStatus([row], 'in_process')}>In process</Button>}
      {hqStatus !== 'accepted' && <Button size="sm" variant="success" icon={Check} disabled={isBusy} aria-expanded={kind === 'accept'} onClick={() => open('accept')}>Accept</Button>}
      {hqStatus !== 'rejected' && <Button size="sm" variant="danger" icon={X} disabled={isBusy} aria-expanded={kind === 'reject'} onClick={() => open('reject')}>Reject</Button>}
    </div>
  );
}

/** What "Open" shows: who it is, the decision, and a part for each thing the admin can look at or change. */
function Person({ row, kind, isBusy, store, showToast, active }) {
  const { app, customer: c } = row;
  const { setPanel, closePanel, decide, update } = store;
  const { name } = toDelete(row);
  const due = dueOfRow(row);
  const open = (next) => setPanel({ id: row.id, kind: next, back: true });
  // Back to what was open before, or closed again when the status in the line asked
  const back = () => (store.panel.back ? open('details') : closePanel());
  // Members whose application was deleted have nothing but their details
  const parts = [
    active && app && { id: 'card', label: 'HQ ID card' },
    active && app && { id: 'cert', label: 'Certificate' },
    app && { id: 'details', label: 'Application' },
    due && { id: 'due', label: 'Extra payment' },
    { id: 'edit', label: 'Edit details' },
  ].filter(Boolean);
  return (
    <div className="adm-panel adm-person">
      <OpenHead name={name} email={c.email} phone={c.phone} busy={isBusy} onDelete={() => store.ask([toDelete(row)])} />

      {kind === 'accept' && (
        <div className="adm-panel adm-panel--ok">
          <h3>Accept membership: {name}</h3>
          <AcceptPanel row={row} busy={isBusy} onCancel={back} onConfirm={(draft) => decide(row, 'accept-member', draft, `${c.name || row.id}'s membership is accepted.`)} />
        </div>
      )}
      {kind === 'reject' && (
        <div className="adm-panel adm-panel--bad">
          <h3>Reject membership: {name}</h3>
          <RejectPanel row={row} busy={isBusy} onCancel={back} onConfirm={(reason) => decide(row, 'reject-member', { reason }, `${c.name || row.id}'s membership is rejected.`)} />
        </div>
      )}

      {kind !== 'accept' && kind !== 'reject' && (
        <>
          {!active && <Decide {...{ row, kind, isBusy, open, store }} />}
          <Tabs items={parts} value={kind} onChange={open} label={`About ${name}`} />
        </>
      )}
      {kind === 'card' && <CardEditor row={row} busy={isBusy} onDone={closePanel} onSave={(patch, done) => update(row, patch, done)} />}
      {kind === 'cert' && (
        <CertificateEditor row={row} busy={isBusy} onDone={closePanel} onSave={async (draft) => { if (await update(row, draft, 'Certificate details saved.')) closePanel(); }} />
      )}
      {kind === 'details' && (
        <Details
          row={row}
          more={[
            ['In process since', row.hqStatus === 'in_process' && app.processingAt && fmtShortDate(app.processingAt)],
            ['Accepted on', row.hqStatus === 'accepted' && row.acceptedAt && fmtShortDate(row.acceptedAt)],
            ['Valid until', row.hqStatus === 'accepted' && row.expiresAt && fmtShortDate(row.expiresAt)],
            ['Application ID', row.id],
            ['IETE HQ member ID', row.ieteMemberId],
            ['Roll number before', app.rollNoBefore && `${app.rollNoBefore}, changed on ${fmtShortDate(app.rollNoChangedAt)}`],
          ]}
          busy={isBusy}
          onDeleteAadhaar={() => store.deleteAadhaar(row)}
        />
      )}
      {kind === 'due' && due && <DuePanel row={row} busy={isBusy} onDone={closePanel} onSettle={(how) => store.settleDue(row, how)} />}
      {kind === 'edit' && <EditDetails id={row.id} details={membershipDetails(app || row.active)} full showToast={showToast} onSaved={store.detailsSaved} onCancel={closePanel} />}
    </div>
  );
}

/** What matters of a member: the card, the number on it, and how long the membership lasts. */
function MemberInfo({ row }) {
  const due = dueOfRow(row);
  return (
    <>
      <div className="adm-cell-line">
        {row.cardIssued ? <Badge tone="ok" icon={IdCard}>Card issued</Badge> : <Badge>Card pending</Badge>}
        {row.ieteMemberId && <strong>{row.ieteMemberId}</strong>}
      </div>
      <div className="adm-muted">Since {fmtShortDate(row.acceptedAt)}{row.expiresAt && `, until ${fmtShortDate(row.expiresAt)}`}</div>
      {due && <div className="adm-warn">{rupees(due.amount)} extra to pay. Portal locked.</div>}
    </>
  );
}

/** What matters now: how long it waits, when it was decided or why not, and the money. */
function Info({ row }) {
  const { app, hqStatus, isPaid, amount } = row;
  const due = dueOfRow(row);
  const when = {
    in_process: app.processingAt && `In process since ${fmtShortDate(app.processingAt)}`,
    accepted: row.acceptedAt && `Accepted ${fmtShortDate(row.acceptedAt)}`,
  }[hqStatus] || `Applied ${fmtShortDate(row.appliedAt)}`;
  return (
    <>
      <div>{when}</div>
      <div className="adm-cell-line">
        <span className="adm-muted">{amount > 0 ? `${rupees(amount)} ${isPaid ? 'paid' : 'not paid'}` : isPaid ? 'No fee' : 'Not paid'}</span>
        {isPaid && app.paymentMode === 'simulator' && <Badge tone="info" icon={FlaskConical}>Test</Badge>}
      </div>
      {due && <div className="adm-warn">{rupees(due.amount)} extra to pay. Portal locked.</div>}
      {hqStatus === 'rejected' && app.rejectionReason && <div className="adm-bad">Reason: {app.rejectionReason}</div>}
    </>
  );
}

/**
 * One line of the list. store: what useMembers returns. start: the part "Open" begins with.
 * isTwice: the same student may be here again. hasPaid: an unpaid try of someone who has a paid
 * application too. active: the line in Active members.
 */
export default function ApplicationRow({ row, store, start, isTwice, hasPaid, onCompare, showToast, active }) {
  const { app, customer: c } = row;
  const rec = app || row.active;
  const { panel, setPanel, closePanel } = store;
  const { name } = toDelete(row);
  const kind = panel.id === row.id ? panel.kind : '';
  const isBusy = store.busyKey === row.id;
  return (
    <PickRow
      id={row.id}
      name={name}
      title={(
        <>
          <div className="adm-cell-line"><strong>{c.sscName || c.name || '—'}</strong></div>
          <div className="adm-muted">{[c.rollNo, [c.branch, yearText(row)].filter(Boolean).join(' '), c.section && `Sec ${c.section}`].filter(Boolean).join(' · ')}</div>
          {yearDoubt(rec) && <div className="adm-warn">{yearDoubt(rec)}</div>}
          {rec.rollNoBefore && isLaterYear(rec) && (
            <div className="adm-warn">Changed their roll number on {fmtShortDate(rec.rollNoChangedAt)}, before: {rec.rollNoBefore}</div>
          )}
          {hasPaid && <div className="adm-warn">Has a paid application too</div>}
          {isTwice && <button type="button" className="adm-link" onClick={onCompare}>May be here twice</button>}
        </>
      )}
      info={active ? <MemberInfo row={row} /> : <Info row={row} />}
      status={app
        ? <StatusSelect name={name} value={row.hqStatus} choices={statusesOf(row)} disabled={isBusy} onPick={(to) => store.setStatus([row], to)} />
        : <Badge tone="ok" icon={CheckCircle2}>Accepted</Badge>}
      open={Boolean(kind)}
      onOpen={() => (kind ? closePanel() : setPanel({ id: row.id, kind: app ? start : 'edit' }))}
    >
      <Person {...{ row, kind, isBusy, store, showToast, active }} />
    </PickRow>
  );
}
