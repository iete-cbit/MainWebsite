import React, { useState } from 'react';
import { Check, IdCard, Trash2, Undo2, X } from 'lucide-react';
import { STUDY_YEARS, currentStudyYear, withRoll, yearDoubt, yearName } from '../../utils/studyYear';
import { useSiteData } from '../../context/SiteDataContext';
import YearNote from '../YearNote';
import { Button, Facts, Field, FormActions } from './AdminUI';
import { dueOfRow } from './useMembers';
import { fmtShortDate, todayIst, rupees } from './memberHelpers';

/** The forms and details that Membership applications and Active members both show. */

/** The year they are in now, not the one they applied in. */
export function yearText(row) {
  const year = currentStudyYear(row.app || row.active);
  return year > 4 ? 'Finished' : yearName(year) || row.customer.year || '';
}

export function AddMember({ accepted, busy, onSave, onClose }) {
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

export function AcceptPanel({ row, busy, onConfirm, onCancel }) {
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

export function RejectPanel({ row, busy, onConfirm, onCancel }) {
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

/** Everything the student wrote and uploaded. more: [[label, value]] to show with it. */
export function Details({ row, more = [], busy, onDeleteAadhaar }) {
  const [showAadhaar, setShowAadhaar] = useState(false);
  const { app } = row;
  const c = row.customer;
  const doubt = yearDoubt(app);
  const hasAadhaar = app.kyc?.aadhaarFront || app.kyc?.aadhaarBack || c.aadharNumber;
  return (
    <>
      <Facts
        items={[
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
          ...more.filter(([, value]) => value),
          ...(c.tshirtSize ? [['T-shirt size', c.tshirtSize]] : []),
          ...(c.formEmail ? [['Google account of the form', c.formEmail]] : []),
          ...(c.otherEmails?.length ? [['Also signs in with', c.otherEmails.join(', ')]] : []),
          ...(app.transactionId ? [['Transaction ID', app.transactionId]] : []),
          ...(app.utr ? [['UTR', app.utr]] : []),
          ...(app.adminNote ? [['Note', app.adminNote]] : []),
          ['Name (Aadhaar)', c.aadharName],
        ]}
      >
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
      </Facts>
      {hasAadhaar && (
        <FormActions>
          <Button variant="danger" icon={Trash2} disabled={busy} onClick={onDeleteAadhaar}>Delete Aadhaar</Button>
        </FormActions>
      )}
    </>
  );
}

/** The student paid for a cheaper plan than the one of their year. */
export function DuePanel({ row, busy, onSettle, onDone }) {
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

export function CertificateEditor({ row, busy, onSave, onDone }) {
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

/** The IETE HQ ID card: whether they have it, and the number on it. onSave(patch, message) */
export function CardEditor({ row, busy, onSave, onDone }) {
  const [hqId, setHqId] = useState(row.ieteMemberId || '');
  const save = async (e) => {
    e.preventDefault();
    if (await onSave({ ieteMemberId: hqId.trim() }, 'HQ Member ID updated.')) onDone();
  };
  return (
    <form onSubmit={save} className="adm-iv-sheet">
      <div className="adm-person-told">
        <p className={row.cardIssued ? '' : 'adm-warn'}>{row.cardIssued ? 'They have their HQ ID card.' : 'They do not have their HQ ID card yet.'}</p>
        <Button size="sm" icon={row.cardIssued ? Undo2 : IdCard} disabled={busy} onClick={() => onSave({ cardIssued: !row.cardIssued }, row.cardIssued ? 'HQ ID card marked pending.' : 'HQ ID card marked issued.')}>
          {row.cardIssued ? 'Card pending' : 'Mark card issued'}
        </Button>
      </div>
      <Field label="IETE HQ Member ID" value={hqId} onChange={setHqId} placeholder="e.g. ISF-2026-104" />
      <FormActions onCancel={onDone}>
        <Button type="submit" variant="primary" disabled={busy}>Save HQ ID</Button>
      </FormActions>
    </form>
  );
}
