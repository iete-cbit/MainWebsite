import React, { useState } from 'react';
import { CheckCircle2, CircleAlert, Hourglass, RefreshCw, Upload, X } from 'lucide-react';
import { api } from '../../utils/api';
import { formRows, readSheetFile } from '../../utils/formUpload';
import { Badge, Button, Field, FileButton, FormActions } from './AdminUI';

const FORMS = {
  membership: {
    title: 'Upload the membership form answers',
    text: 'New students are added here as applications. Students who are already here keep the decision you made, and only their empty details are filled in.',
    action: 'upload-applications',
    after: 'Plan and fee are set from their year of study. No emails are sent.',
    results: { new: 'new', filled: 'get missing details', same: 'already here', problem: 'cannot be added' },
    done: (n) => `${n} application${n === 1 ? '' : 's'} saved.`,
  },
  recruitment: {
    title: 'Upload the recruitment form answers',
    text: 'Students are found by their roll number, so upload the membership form first. Accepted second-year members become candidates at once. The others wait until their membership is accepted.',
    action: 'upload-recruitment',
    after: 'Forms that are already here stay as they are. No emails are sent.',
    results: { new: 'new candidates', waiting: 'wait for their membership', same: 'already here', problem: 'cannot be added' },
    done: (n) => `${n} recruitment form${n === 1 ? '' : 's'} saved.`,
  },
};
const TONES = { new: ['ok', CheckCircle2], filled: ['info', RefreshCw], waiting: ['wait', Hourglass], same: [undefined, null], problem: ['bad', CircleAlert] };
const AT_ONCE = 300;

/** Puts the answers of one of the club's Google Forms on the website: choose the file, look, save. */
export default function FormUpload({ kind, showToast, onDone, onClose }) {
  const form = FORMS[kind];
  const [sheet, setSheet] = useState(null); // { name, rows, results }
  const [hqStatus, setHqStatus] = useState('applied');
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');

  const send = async (rows, dryRun) => {
    const results = [];
    for (let i = 0; i < rows.length; i += AT_ONCE) {
      const out = await api(`/api/admin?action=${form.action}`, { method: 'POST', body: { rows: rows.slice(i, i + AT_ONCE), hqStatus, dryRun } });
      results.push(...out.results);
    }
    return results;
  };

  const choose = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('read');
    setProblem('');
    setSheet(null);
    try {
      const rows = formRows(await readSheetFile(file), kind);
      setSheet({ name: file.name, rows, results: await send(rows, true) });
    } catch (err) {
      setProblem(err.message);
    }
    setBusy('');
  };

  const saves = (r) => r.result === 'new' || r.result === 'filled' || r.result === 'waiting';
  const save = async () => {
    setBusy('save');
    try {
      const results = await send(sheet.rows, false);
      showToast(form.done(results.filter(saves).length));
      onDone();
    } catch (err) {
      setProblem(err.message);
      setBusy('');
    }
  };

  const count = sheet ? sheet.results.filter(saves).length : 0;
  const notes = sheet ? sheet.results.filter((r) => r.note && r.result !== 'filled').sort((a, b) => (b.result === 'problem') - (a.result === 'problem')) : [];

  return (
    <div className="adm-card adm-card--edit">
      <div className="adm-card-head">
        <h3>{form.title}</h3>
        <Button size="icon" icon={X} aria-label="Close" title="Close" onClick={onClose} />
      </div>
      <p className="adm-head-text">
        In Google Sheets, open <strong>File, Download, Microsoft Excel (.xlsx)</strong>, then choose that file here. {form.text} You can upload the same sheet again whenever new answers arrive.
      </p>

      {problem && <p className="adm-warn" role="alert">{problem}</p>}
      {sheet && (
        <div className="adm-upload" role="status">
          <strong className="adm-wrap">{sheet.name}: {sheet.rows.length} answer{sheet.rows.length === 1 ? '' : 's'}</strong>
          <div className="adm-badges">
            {Object.entries(form.results).map(([result, label]) => {
              const n = sheet.results.filter((r) => r.result === result).length;
              const [tone, icon] = TONES[result];
              return n > 0 && <Badge key={result} tone={tone} icon={icon}>{n} {label}</Badge>;
            })}
          </div>
          {notes.length > 0 && (
            <ul>
              {notes.map((r) => (
                <li key={r.row}><strong>{r.name || `Row ${r.row}`}</strong> {r.rollNo && <span className="adm-muted">{r.rollNo}</span>} <span className={r.result === 'problem' ? 'adm-bad' : ''}>{r.note}</span></li>
              ))}
            </ul>
          )}
          {kind === 'membership' && sheet.results.some((r) => r.result === 'new') && (
            <Field label="Put the new ones in" options={[['applied', 'New'], ['in_process', 'In process (sent to IETE HQ)']]} value={hqStatus} onChange={setHqStatus} />
          )}
          <p className="adm-muted">{count ? `Nothing is saved yet. ${form.after}` : 'There is nothing new to save in this file.'}</p>
        </div>
      )}

      <FormActions onCancel={onClose}>
        <FileButton icon={Upload} variant={sheet ? 'secondary' : 'primary'} accept=".xlsx,.csv,.tsv,.txt" disabled={Boolean(busy)} onChange={choose}>
          {busy === 'read' ? 'Reading...' : sheet ? 'Choose another file' : 'Choose file'}
        </FileButton>
        {count > 0 && <Button variant="primary" disabled={Boolean(busy)} onClick={save}>{busy === 'save' ? 'Saving...' : `Save ${count}`}</Button>}
      </FormActions>
    </div>
  );
}
