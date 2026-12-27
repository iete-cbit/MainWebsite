import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { api } from '../../utils/api';
import { marksOf, maxOf } from '../../utils/interviewPanel';
import { CandidateCard } from './candidateParts';
import { post } from './useRoom';

const DRAFTS = 'iv-draft-';
const KEEP_MS = 2 * 24 * 60 * 60 * 1000;

/** Marks that are typed but not saved, kept in this browser. Those of old interviews are thrown away. */
function readDraft(key) {
  try {
    for (const name of Object.keys(localStorage)) {
      if (name.startsWith(DRAFTS) && name !== key && !(Date.now() - JSON.parse(localStorage.getItem(name))?.at < KEEP_MS)) localStorage.removeItem(name);
    }
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function writeDraft(key, value) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    // private mode: the server still keeps them
  }
}

const fields = (from) => ({ marks: from?.marks || {}, comment: from?.comment || '', team: from?.team || '', position: from?.position || '' });
const newerThan = (draft, mine) => Boolean(draft) && draft.at > (mine ? Date.parse(mine.at) : 0);

/**
 * A head's evaluation of the candidate in the room, on their own team's form. What is typed is kept in
 * this browser and on the server, so it is still there after a refresh, a crash or on another device.
 * Use it with the Interview ID as its key: marks must never move on to the next candidate.
 */
export default function Evaluation({ candidate, person, questions, teams, positions, mine }) {
  const { interviewId } = candidate;
  const key = `${DRAFTS}${interviewId}-${person.id}-${person.team}`;
  const [start] = useState(() => {
    const draft = readDraft(key);
    return newerThan(draft, mine) ? draft : null;
  });
  const [form, setForm] = useState(() => fields(start || mine));
  const [changed, setChanged] = useState(Boolean(start));
  const [saved, setSaved] = useState(mine);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const typed = useRef(false);
  const sending = useRef(0);
  const sent = useRef(null);

  // What was typed on another device, or before a crash
  useEffect(() => {
    api(`/api/interview?action=draft&interviewId=${encodeURIComponent(interviewId)}`)
      .then(({ draft }) => {
        if (typed.current || !newerThan(draft, mine) || (start && start.at >= draft.at)) return;
        setForm(fields(draft));
        setChanged(true);
      })
      .catch(() => {});
    return () => clearTimeout(sending.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Saved on another device, or corrected in the admin panel
  useEffect(() => {
    setSaved(mine);
    if (!typed.current && mine && !changed) setForm(fields(mine));
  }, [mine?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (change) => {
    const next = { ...form, ...change };
    typed.current = true;
    setForm(next);
    setChanged(true);
    setProblem('');
    writeDraft(key, { ...next, at: Date.now() });
    clearTimeout(sending.current);
    sending.current = setTimeout(() => {
      sent.current = post('draft', { interviewId, ...next }).catch(() => {});
    }, 1200);
  };

  const save = async (e) => {
    e.preventDefault();
    if (!form.team) {
      setProblem('Choose the team that suits this candidate best.');
      return;
    }
    clearTimeout(sending.current);
    setBusy(true);
    // A draft that arrives after the evaluation would look like newer changes
    await sent.current;
    try {
      const marks = Object.fromEntries(questions.map((q) => [q.id, form.marks[q.id]]));
      const out = await post('evaluate', { interviewId, ...form, marks });
      writeDraft(key, null);
      typed.current = false;
      setSaved(out.mine);
      setChanged(false);
      setProblem('');
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="ivr-eval" onSubmit={save}>
      <CandidateCard candidate={candidate} />
      <div className="ivr-eval-head">
        <h3>{person.team} team evaluation</h3>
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
          {(!saved?.position || positions.includes(saved.position) ? positions : [saved.position, ...positions]).map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      <label className="ivr-comment">
        <span>Comments (optional)</span>
        <textarea rows={3} maxLength={600} value={form.comment} onChange={(e) => set({ comment: e.target.value })} />
      </label>
      {problem && <p className="ivr-problem" role="alert">{problem}</p>}
      {saved && !changed && <p className="ivr-saved"><CheckCircle2 aria-hidden="true" /> {saved.byAdmin ? 'Changed by the recruitment team in the admin panel.' : 'Saved.'} You can change it until the interview is finished.</p>}
      {saved && changed && !problem && <p className="ivr-todo">Your changes are not saved yet.</p>}
      <button type="submit" className="ivr-btn is-main is-wide" disabled={busy || (Boolean(saved) && !changed)}>
        {busy ? 'Saving...' : saved ? 'Update my evaluation' : 'Save my evaluation'}
      </button>
      <p className="ivr-small">Only you and the recruitment team in the admin panel can see this. They choose the final team and position.</p>
    </form>
  );
}
