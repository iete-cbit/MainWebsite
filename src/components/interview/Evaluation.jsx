import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { api } from '../../utils/api';
import { marksOf, maxOf } from '../../utils/interviewPanel';

const draftKey = (id, person) => `iv-draft-${id}-${person.id}-${person.team}`;

function readDraft(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key));
  } catch {
    return null;
  }
}

function writeDraft(key, value) {
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch {
    // private mode: marks are kept only while the page is open
  }
}

/** A head's evaluation of one candidate, on their own team's form. Unsaved marks survive a refresh or a dropped call. */
export default function Evaluation({ interview, person, questions, teams, positions, onSaved }) {
  const key = draftKey(interview.id, person);
  const { mine } = interview;
  const [form, setForm] = useState(() => readDraft(key) || { marks: mine?.marks || {}, comment: mine?.comment || '', team: mine?.team || '', position: mine?.position || '' });
  const [changed, setChanged] = useState(() => Boolean(readDraft(key)));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (changed) writeDraft(key, form);
  }, [changed, form, key]);

  const set = (change) => {
    setForm((f) => ({ ...f, ...change }));
    setChanged(true);
    setProblem('');
  };

  const save = async (e) => {
    e.preventDefault();
    if (!form.team) {
      setProblem('Choose the team that suits this candidate best.');
      return;
    }
    setBusy(true);
    try {
      const marks = Object.fromEntries(questions.map((q) => [q.id, form.marks[q.id]]));
      const { mine: saved } = await api('/api/interview?action=evaluate', { method: 'POST', body: { id: interview.id, ...form, marks } });
      writeDraft(key, null);
      setChanged(false);
      setProblem('');
      onSaved(interview.id, saved);
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="ivr-eval" onSubmit={save}>
      <div className="ivr-eval-head">
        <div>
          <h2>{interview.name}</h2>
          <p>{interview.about}</p>
          <h3>{person.team} team evaluation</h3>
        </div>
        <strong aria-live="polite">{marksOf(questions, form.marks)}<small> / {maxOf(questions)}</small></strong>
      </div>
      {questions.map((c) => (
        <label key={c.id} className="ivr-mark">
          <span>{c.label} <small>out of {c.max}</small></span>
          <input
            type="number" min="0" max={c.max} step="0.5" required inputMode="decimal"
            value={form.marks[c.id] ?? ''}
            onChange={(e) => set({ marks: { ...form.marks, [c.id]: e.target.value } })}
          />
        </label>
      ))}
      <fieldset className="ivr-teams">
        <legend>Best team for this candidate</legend>
        {teams.map((team) => (
          <label key={team} className={form.team === team ? 'is-on' : ''}>
            <input type="radio" name="team" value={team} checked={form.team === team} onChange={() => set({ team })} />
            {team}
          </label>
        ))}
      </fieldset>
      <label className="ivr-comment">
        <span>Position that suits them best</span>
        <select required value={form.position || ''} onChange={(e) => set({ position: e.target.value })}>
          <option value="">Choose</option>
          {(!mine?.position || positions.includes(mine.position) ? positions : [mine.position, ...positions]).map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      <label className="ivr-comment">
        <span>Comments (optional)</span>
        <textarea rows={3} maxLength={600} value={form.comment} onChange={(e) => set({ comment: e.target.value })} />
      </label>
      {problem && <p className="ivr-problem" role="alert">{problem}</p>}
      {mine && !changed && <p className="ivr-saved"><CheckCircle2 aria-hidden="true" /> {mine.byAdmin ? 'Changed by the recruitment team in the admin panel.' : 'Saved.'} You can still change it.</p>}
      <button type="submit" className="ivr-btn is-main is-wide" disabled={busy || (Boolean(mine) && !changed)}>
        {busy ? 'Saving...' : mine ? 'Update my evaluation' : 'Save my evaluation'}
      </button>
      <p className="ivr-small">Only you and the recruitment team in the admin panel can see this. They choose the final team and position.</p>
    </form>
  );
}
