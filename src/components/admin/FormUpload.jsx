import React, { useState } from 'react';
import { CheckCircle2, CircleAlert, CircleHelp, Download, GitCompareArrows, Hourglass, RefreshCw, Upload, X } from 'lucide-react';
import { api } from '../../utils/api';
import { downloadTextFile } from '../../utils/cmsExport';
import { MEMBERS_TEMPLATE, formRows, parseCells, readSheetFile } from '../../utils/formUpload';
import { Badge, Button, Field, FileButton, FormActions } from './AdminUI';
import CompareCard from './CompareCard';

const FROM_GOOGLE = <>In Google Sheets, open <strong>File, Download, Microsoft Excel (.xlsx)</strong>, then choose that file here. You can upload the same sheet again whenever new answers arrive.</>;

const SHEETS = {
  membership: {
    title: 'Upload the membership form answers',
    text: <>{FROM_GOOGLE} Every student is added once, also when they sent the form twice or are here already. Your decisions stay.</>,
    action: 'upload-applications',
    after: 'Plan and fee are set from their year of study. No emails are sent.',
    results: { new: 'new', filled: 'get missing details', differs: 'here with other details', same: 'already here', problem: 'cannot be added' },
  },
  recruitment: {
    title: 'Upload the recruitment form answers',
    text: <>{FROM_GOOGLE} Students are found by their roll number, so upload the membership form first. Accepted second-year members become candidates at once. The others wait until their membership is accepted.</>,
    action: 'upload-recruitment',
    after: 'No emails are sent.',
    results: { new: 'new candidates', waiting: 'wait for their membership', differs: 'sent other answers', same: 'already here', problem: 'cannot be added' },
  },
  members: {
    title: 'Import active members',
    text: <>For students IETE HQ has already accepted. Choose an <strong>.xlsx</strong> or <strong>.csv</strong> file from Excel or Google Sheets, or paste rows below. Only <strong>name</strong> and <strong>roll number</strong> are required, and the year is the one they are in today. Students who wait here for HQ are accepted, and nobody is added twice.</>,
    action: 'upload-applications',
    after: 'No emails are sent.',
    results: { new: 'new', accepted: 'accepted now', filled: 'get missing details', differs: 'here with other details', same: 'already here', problem: 'cannot be added' },
  },
};
const TONES = { new: ['ok', CheckCircle2], accepted: ['ok', CheckCircle2], filled: ['info', RefreshCw], differs: ['wait', GitCompareArrows], waiting: ['wait', Hourglass], same: [undefined, null], problem: ['bad', CircleAlert] };

const AT_ONCE = 50; // students saved in one go
const FIRST = 5; // questions shown before "Show the others"

const saves = (r) => r.result !== 'same' && r.result !== 'problem';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "Saved: 12 added, 3 updated. 1 without an answer is left out." */
function summary(results, left) {
  const count = (test) => results.filter(test).length;
  const usesSheet = (r) => r.result === 'differs' && r.ask.choice !== 'keep';
  return `Saved: ${[
    [count((r) => r.result === 'new'), 'added'],
    [count((r) => r.result === 'accepted'), 'accepted'],
    [count((r) => r.result === 'waiting'), 'waiting for their membership'],
    [count((r) => r.result === 'filled' || usesSheet(r)), 'updated'],
    [count((r) => r.result === 'differs' && !usesSheet(r)), 'kept as on the website'],
  ].filter(([n]) => n).map(([n, what]) => `${n} ${what}`).join(', ')}.${left ? ` ${left} without an answer ${left === 1 ? 'is' : 'are'} left out.` : ''}`;
}

/**
 * Puts a spreadsheet on the website: choose the file, look, save. kind: 'membership' or 'recruitment' for
 * the answers of the club's Google Forms, 'members' for a list of members IETE HQ has accepted.
 * The server finds students who are in it twice or here already. What differs is shown side by side, and
 * where it may be one student or two, nothing is saved for them until the admin has answered.
 */
export default function FormUpload({ kind, showToast, onDone, onClose }) {
  const about = SHEETS[kind];
  const [sheet, setSheet] = useState(null); // { name, rows, results }
  const [choices, setChoices] = useState({}); // { [row]: 'keep' or the row to use }
  const [apart, setApart] = useState([]); // rows of students the admin told apart: [[2, 5], [9]]
  const [hqStatus, setHqStatus] = useState(kind === 'members' ? 'accepted' : 'applied');
  const [text, setText] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');

  const send = async (body) => (await api(`/api/admin?action=${about.action}`, { method: 'POST', body: { hqStatus, ...body } })).results;

  /** Looks at the rows without saving anything. */
  const look = async (name, getRows) => {
    setBusy('read');
    setProblem('');
    setSheet(null);
    setChoices({});
    setApart([]);
    setShowAll(false);
    try {
      const rows = formRows(await getRows(), kind);
      setSheet({ name, rows, results: await send({ rows, dryRun: true }) });
    } catch (err) {
      setProblem(err.message);
    }
    setBusy('');
  };
  const chooseFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setText('');
    look(file.name, () => readSheetFile(file));
  };

  const isApart = (r) => apart.some((rows) => rows.some((n) => r.rows.includes(n)));
  const lookAgain = async (nextApart) => {
    setBusy('check');
    setProblem('');
    try {
      const results = await send({ rows: sheet.rows, choices, apart: nextApart.flat(), dryRun: true });
      setApart(nextApart);
      setSheet({ ...sheet, results });
    } catch (err) {
      setProblem(err.message);
    }
    setBusy('');
  };

  const results = sheet?.results || [];
  const chosen = (r) => choices[r.row] ?? r.ask.choice;
  const isOpen = (r) => Boolean(r.ask) && !chosen(r);
  const open = results.filter(isOpen).length;
  const toSave = results.filter((r) => saves(r) && !isOpen(r));
  const isQuestion = (r) => r.ask.kind === 'likely'; // one student or two?
  const asks = results.filter((r) => r.ask).sort((a, b) => isQuestion(b) - isQuestion(a));
  const surely = asks.filter((r) => r.ask.kind === 'same');
  const choose = (more) => setChoices((before) => ({ ...before, ...more }));
  const chooseAll = (n) => choose(Object.fromEntries(surely.map((r) => [r.row, r.ask.people[n].id])));
  const all = (n) => surely.every((r) => chosen(r) === r.ask.people[n].id);
  const notes = results.filter((r) => !r.ask && (r.note || isApart(r))).sort((a, b) => (b.result === 'problem') - (a.result === 'problem'));

  /** A few students at a time, so the admin sees how far it is and one slow answer cannot lose the rest. */
  const save = async () => {
    setProblem('');
    const done = [];
    try {
      for (let i = 0; i < toSave.length; i += AT_ONCE) {
        setBusy(toSave.length > AT_ONCE ? `${i} of ${toSave.length} saved...` : 'Saving...');
        const part = new Set(toSave.slice(i, i + AT_ONCE).flatMap((r) => r.rows));
        done.push(...await send({ rows: sheet.rows.filter((r) => part.has(r.row)), choices, apart: apart.flat() }));
      }
      showToast(summary(done, open));
      onDone();
    } catch (err) {
      setProblem(`${err.message}${done.length ? ` ${done.length} of ${toSave.length} are saved.` : ''} Press Save again.`);
      // What is saved by now is not offered again
      const now = await send({ rows: sheet.rows, choices, apart: apart.flat(), dryRun: true }).catch(() => null);
      if (now) setSheet({ ...sheet, results: now });
      setBusy('');
    }
  };

  const who = (r) => <><strong>{r.name || `Row ${r.row}`}</strong> {r.rollNo && <span className="adm-muted">{r.rollNo}</span>}</>;

  return (
    <div className="adm-card adm-card--edit">
      <div className="adm-card-head">
        <h3>{about.title}</h3>
        <Button size="icon" icon={X} aria-label="Close" title="Close" onClick={onClose} />
      </div>
      <p className="adm-head-text">{about.text}</p>
      {kind === 'members' && (
        <Field
          label="Rows from your spreadsheet"
          rows={4}
          value={text}
          disabled={Boolean(busy)}
          onChange={(value) => { setText(value); setSheet(null); setProblem(''); }}
          placeholder={'name,rollNo,email,phone,branch,year,ieteMemberId,acceptedAt,expiresAt\nSai Charan,160124735042,sai@cbit.ac.in,9876543210,ECE,3rd Year,ISF-2026-001,2026-08-15,2028-08-15'}
        />
      )}

      {problem && <p className="adm-warn" role="alert">{problem}</p>}
      {sheet && (
        <div className="adm-upload" role="status">
          <strong className="adm-wrap">
            {sheet.name}: {plural(sheet.rows.length, kind === 'members' ? 'row' : 'answer')}{results.length < sheet.rows.length && ` from ${plural(results.length, 'student')}`}
          </strong>
          <div className="adm-badges">
            {Object.entries(about.results).map(([result, label]) => {
              const n = results.filter((r) => r.result === result && !isOpen(r)).length;
              const [tone, icon] = TONES[result];
              return n > 0 && <Badge key={result} tone={tone} icon={icon}>{n} {label}</Badge>;
            })}
            {open > 0 && <Badge tone="wait" icon={CircleHelp}>{open} {open === 1 ? 'needs' : 'need'} your answer</Badge>}
          </div>

          {notes.length > 0 && (
            <ul>
              {notes.map((r) => (
                <li key={r.row}>
                  {who(r)} <span className={r.result === 'problem' ? 'adm-bad' : ''}>{r.note}</span>
                  {isApart(r) && (
                    <> <span>Counts as a student of their own.</span>{' '}
                      <button type="button" className="adm-link" disabled={Boolean(busy)} onClick={() => lookAgain(apart.filter((rows) => !rows.some((n) => r.rows.includes(n))))}>Undo</button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}

          {asks.length > 0 && (
            <section className="adm-compares" aria-label="Please check">
              <div className="adm-compares-head">
                <div>
                  <h4>Please check {asks.length === 1 ? 'this student' : `these ${asks.length} students`}</h4>
                  <p className="adm-muted">
                    Only what differs is shown.
                    {asks.some(isQuestion) && ' Where it may be one student or two, nothing is saved until you answer.'}
                    {!asks.every(isQuestion) && ` ${asks.some(isQuestion) ? 'For the others one' : 'One'} side is already chosen: change it where the other one is right.`}
                  </p>
                </div>
                {surely.length > 1 && (
                  <div className="adm-compares-all">
                    <Button size="sm" aria-pressed={all(0)} disabled={Boolean(busy)} onClick={() => chooseAll(0)}>Keep website for all</Button>
                    <Button size="sm" aria-pressed={all(1)} disabled={Boolean(busy)} onClick={() => chooseAll(1)}>Use the sheet for all</Button>
                  </div>
                )}
              </div>
              {(showAll ? asks : asks.slice(0, FIRST)).map((r) => (
                <CompareCard
                  key={r.row}
                  name={r.name}
                  rollNo={r.rollNo}
                  text={[r.ask.text, r.note].filter(Boolean).join(' ')}
                  people={r.ask.people}
                  fields={r.ask.fields}
                  choice={chosen(r)}
                  onChoose={(id) => choose({ [r.row]: id })}
                  other={r.ask.apart && {
                    label: `No, ${r.ask.apart === 'Two students' ? 'these are two students' : 'this is another student'}`,
                    onClick: () => lookAgain([...apart, r.rows]),
                  }}
                  disabled={Boolean(busy)}
                />
              ))}
              {!showAll && asks.length > FIRST && (
                <Button size="sm" onClick={() => setShowAll(true)}>Show the other {asks.length - FIRST}</Button>
              )}
            </section>
          )}

          {kind === 'membership' && results.some((r) => r.result === 'new' || r.ask?.kind === 'rejected') && (
            <Field label="Put the new ones in" options={[['applied', 'New'], ['in_process', 'In process (sent to IETE HQ)']]} value={hqStatus} onChange={setHqStatus} />
          )}
          <p className="adm-muted">
            {toSave.length ? `Nothing is saved yet. ${about.after}` : open ? 'Please answer first, then you can save.' : 'There is nothing new to save here.'}
            {toSave.length > 0 && open > 0 && ` ${plural(open, 'student')} without an answer ${open === 1 ? 'is' : 'are'} left out.`}
          </p>
        </div>
      )}

      <FormActions onCancel={onClose}>
        {kind === 'members' && (
          <Button icon={Download} onClick={() => downloadTextFile('iete-active-members-template.csv', MEMBERS_TEMPLATE, 'text/csv;charset=utf-8')}>Template</Button>
        )}
        <FileButton icon={Upload} variant={sheet || text.trim() ? 'secondary' : 'primary'} accept=".xlsx,.csv,.tsv,.txt" disabled={Boolean(busy)} onChange={chooseFile}>
          {busy === 'read' ? 'Reading...' : sheet ? 'Choose another file' : 'Choose file'}
        </FileButton>
        {!sheet && text.trim() && (
          <Button variant="primary" disabled={Boolean(busy)} onClick={() => look('Pasted rows', () => parseCells(text))}>Check rows</Button>
        )}
        {toSave.length > 0 && (
          <Button variant="primary" disabled={Boolean(busy)} onClick={save}>{busy === 'check' ? 'Checking...' : busy || `Save ${toSave.length}`}</Button>
        )}
      </FormActions>
    </div>
  );
}
