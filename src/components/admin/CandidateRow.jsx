import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { firstPreference } from '../../utils/recruitment';
import { Badge, Button, Field, FormActions, OpenHead, PickRow, Tabs } from './AdminUI';
import EditDetails from './EditDetails';
import { EvaluationSummary, FinalChoice, PanelSuggests } from './InterviewPanel';
import { SlotEditor } from './InterviewSchedule';
import { StatusSelect } from './Status';
import { fmtShortDate, fmtSlot, isTold } from './memberHelpers';

/** One candidate in Admin → EB recruitment: a short line, and everything else behind "Open". */

function RoleEditor({ ivRow, runIv, busy, onDone }) {
  const [role, setRole] = useState(ivRow.ebRole || '');
  const save = async (e) => {
    e.preventDefault();
    const out = await runIv(ivRow.id, 'update', { id: ivRow.candidateId, patch: { ebRole: role } }, 'Position saved.');
    if (out) onDone();
  };
  return (
    <form onSubmit={save} className="adm-iv-sheet">
      <div className="adm-fields">
        <Field
          label="Position on the Executive Board (printed on their Vault ID card)"
          wide
          value={role}
          onChange={setRole}
          maxLength={60}
          placeholder="e.g. Treasurer, Design Lead"
        />
      </div>
      <FormActions onCancel={onDone}>
        <Button type="submit" variant="primary" disabled={busy}>Save position</Button>
      </FormActions>
    </form>
  );
}

/** Everything about a candidate in one place: who they are, their membership, and their answers. */
function FormDetails({ row }) {
  const c = row.customer || {};
  const { submittedAt, answers } = row.recruitment;
  const about = [
    ['Name', c.name],
    ['Roll number', c.rollNo],
    ['Year', c.year],
    ['Branch and section', [c.branch, c.section && `Sec ${c.section}`].filter(Boolean).join(' · ')],
    ['Email', c.email],
    ['Official email', c.officialEmail],
    ['Phone', c.phone],
    ['Wing', c.wing],
    ['Membership', [row.member?.planName, row.member?.id].filter(Boolean).join(' · ')],
    ['Membership accepted on', row.member?.acceptedAt && fmtShortDate(row.member.acceptedAt)],
    ['IETE HQ member ID', row.member?.ieteMemberId],
    ['Form sent on', fmtSlot(submittedAt)],
  ].filter(([, value]) => value);
  return (
    <div className="adm-answers">
      <h4>Student</h4>
      <dl className="is-short">{about.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <h4>Answers</h4>
      <dl>
        {answers.map((a) => (
          <div key={a.id}>
            <dt>{a.label}</dt>
            <dd>{a.type === 'url' ? <a className="adm-link" href={a.value} target="_blank" rel="noopener noreferrer">{a.value}</a> : a.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* ---------------------------------------------------------------- everything about them */

/** What "Open" shows: a part for each thing the admin can look at or change. */
function Person({ row, part, setPart, board, interviews, runIv, busy, isBusy, canTell, emailTimes, showToast, onSaved, onDelete, onClose }) {
  const c = row.customer || {};
  const isCandidate = Boolean(row.recruitment);
  const parts = [
    isCandidate && { id: 'form', label: 'Form' },
    isCandidate && { id: 'time', label: 'Interview time' },
    isCandidate && (row.slotAt || row.score !== null) && { id: 'score', label: 'Scorecards' },
    { id: 'edit', label: 'Edit details' },
  ].filter(Boolean);
  return (
    <div className="adm-panel adm-person">
      <OpenHead name={c.name} email={c.email} phone={c.phone} busy={isBusy} onDelete={onDelete} />
      {part === 'role'
        ? <RoleEditor ivRow={row} runIv={runIv} busy={busy} onDone={onClose} />
        : <Tabs items={parts} value={part} onChange={setPart} label={`About ${c.name}`} />}
      {part === 'form' && <FormDetails row={row} />}
      {part === 'time' && (
        <>
          {canTell && (
            <div className="adm-person-told">
              <p className={isTold(row) ? '' : 'adm-warn'}>
                {row.toTell ? `They were told ${fmtSlot(row.notifiedSlot)}. The new time is emailed by itself.` : row.notifiedAt ? 'They got an email with their time.' : 'They were not told this time by email yet.'}
              </p>
              <Button
                size="sm"
                icon={Send}
                disabled={isBusy}
                onClick={() => runIv(row.id, 'notify', { ids: [row.candidateId] }, (d) => (d.sent ? `Time emailed to ${c.name}.` : 'The email could not be sent. Please check the address.'))}
              >
                {isTold(row) ? 'Email again' : 'Email time'}
              </Button>
            </div>
          )}
          <SlotEditor row={row} others={interviews} settings={board.settings} canEmail={Boolean(board.email)} runIv={runIv} busy={busy} emailTimes={emailTimes} onDone={onClose} />
        </>
      )}
      {part === 'score' && <EvaluationSummary ivRow={row} board={board} runIv={runIv} busy={busy} />}
      {part === 'edit' && (
        <EditDetails
          id={row.candidateId}
          details={{ ...c, year: row.member?.year || c.year }}
          questions={isCandidate ? board.settings.recruitment.questions : []}
          answers={row.recruitment?.answers}
          showToast={showToast}
          onSaved={onSaved}
          onCancel={onClose}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- the line in the list */

/** '72.5 / 100 from only 4 of 6 scorecards' */
function Score({ row, all }) {
  const n = new Set((row.evaluations || []).map((e) => e.forTeam)).size;
  if (row.score === null && !n) return null;
  return (
    <div>
      {row.score !== null && <><strong>{row.score}</strong> / 100 </>}
      {n > 0 && <span className={n < all ? 'adm-warn' : 'adm-muted'}>{row.score !== null && 'from '}{n < all ? `only ${n} of ${all} scorecards` : `all ${n} scorecards`}</span>}
    </div>
  );
}

/**
 * One line of a list. step: what the admin is doing now, which decides what the line tells and which
 * part "Open" starts with. placing: the team and position are chosen in this list.
 */
export default function CandidateRow({ row, step, placing, isCut, status, choices, onStatus, part, setPart, cardCount, canTell, onChange, ...rest }) {
  const { board, isBusy } = rest;
  const c = row.customer || {};
  const isCandidate = Boolean(row.recruitment);
  const isEb = row.ebStatus === 'selected';
  const hasScore = isCandidate && (row.slotAt || row.score !== null);
  const start = !isCandidate ? 'edit' : step === 'times' ? 'time' : (step === 'interviews' || step === 'board') && hasScore ? 'score' : 'form';
  const isOver = status === 'scheduled' && !canTell && (step === 'times' || step === 'interviews');
  return (
    <PickRow
      id={row.id}
      name={c.name}
      className={isCut ? 'adm-iv-cut' : ''}
      title={(
        <>
          <div className="adm-cell-line">
            {step === 'board' && row.rank && <b className="adm-iv-rank">#{row.rank}</b>}
            <strong>{c.name || '—'}</strong>
            {step !== 'board' && isEb && <Badge tone="ok">EB</Badge>}
            {step !== 'board' && row.ebStatus === 'not_selected' && <Badge>Not selected</Badge>}
          </div>
          <div className="adm-muted">{[c.rollNo, [c.branch, c.year].filter(Boolean).join(' '), c.section && `Sec ${c.section}`].filter(Boolean).join(' · ')}</div>
          {row.member?.yearDoubt && <div className="adm-warn">{row.member.yearDoubt}</div>}
          {!placing && isEb && (row.team || row.ebRole) && <div className="adm-ok">{[row.team && `${row.team} team`, row.ebRole].filter(Boolean).join(' · ')}</div>}
        </>
      )}
      info={(
        <>
          {(step === 'forms' || (step === 'times' && !row.slotAt)) && (
            <>
              {(row.recruitment?.answers || []).filter((a) => a.type === 'select').map((a) => (
                <div key={a.id}><span className="adm-muted">{a.label}:</span> <strong>{a.value}</strong></div>
              ))}
              <div className="adm-muted">Sent {fmtSlot(row.recruitment?.submittedAt)}</div>
            </>
          )}
          {(step === 'times' || step === 'interviews') && row.slotAt && <div><strong>{fmtSlot(row.slotAt)}</strong></div>}
          {step === 'times' && row.slotAt && firstPreference(row) && <div><span className="adm-muted">First preference:</span> {firstPreference(row)}</div>}
          {(step === 'times' || step === 'interviews') && row.slotAt && canTell && board.email && (
            <div className={isTold(row) ? 'adm-muted' : 'adm-warn'}>{row.toTell ? `Told ${fmtSlot(row.notifiedSlot)}, new email follows` : row.notifiedAt ? 'Time emailed' : 'Not emailed yet'}</div>
          )}
          {(step === 'times' || step === 'interviews') && row.missed > 0 && !['done', 'in_progress'].includes(status) && (
            <div className="adm-warn">{status === 'no_show' ? `Did not come ${row.missed} times` : row.missed === 1 ? 'Did not come in their turn, so they got a new time' : `Did not come ${row.missed} times, so they got a new time`}</div>
          )}
          {isOver && <div className="adm-warn">This time is over</div>}
          {(step === 'interviews' || step === 'board') && isCandidate && <Score row={row} all={cardCount} />}
          {step === 'board' && !isCandidate && <div className="adm-muted">{row.source === 'manual' ? 'Added by hand' : 'Chosen without a form'}</div>}
          {step === 'board' && <PanelSuggests evaluations={row.evaluations} />}
          {placing && isEb && (
            <FinalChoice
              ivRow={row}
              teams={board.teams || []}
              positions={board.settings.positions}
              name={c.name}
              busy={isBusy}
              onChange={onChange}
              onType={() => setPart('role')}
            />
          )}
        </>
      )}
      status={<StatusSelect what={step === 'board' ? 'Executive Board' : 'Interview'} name={c.name} value={status || ''} choices={choices} disabled={isBusy} onPick={onStatus} />}
      open={Boolean(part)}
      onOpen={() => setPart(part ? '' : start)}
    >
      <Person row={row} part={part} setPart={setPart} canTell={canTell && Boolean(board.email)} onClose={() => setPart('')} {...rest} />
    </PickRow>
  );
}
