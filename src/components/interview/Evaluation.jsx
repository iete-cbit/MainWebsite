import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { api } from '../../utils/api';
import { CandidateCard } from './candidateParts';
import ScoreFields, { NoCandidate, fieldsOf } from './ScoreFields';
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

const newerThan = (draft, mine) => Boolean(draft) && draft.at > (mine ? Date.parse(mine.at) : 0);

/** A head's scorecard before anybody is in the room. */
export function EmptyCard({ person, questions, teams, positions }) {
  return (
    <div className="ivr-eval">
      <NoCandidate> For candidates who did not choose {person.card}, it has the general questions instead.</NoCandidate>
      <ScoreFields title={`${person.card} team scorecard`} questions={questions} teams={teams} positions={positions} form={fieldsOf()} />
    </div>
  );
}

/**
 * A head's scorecard for the candidate in the room: their own team's when the candidate chose that team,
 * or else (`isGeneral`) the general one. The server decides which. What is typed is kept in this browser
 * and on the server, so it is still there after a refresh, a crash or on another device.
 * Use it with the Interview ID and the kind of scorecard as its key: marks must never move on to the next
 * candidate or to other questions.
 * fill: { id, team, note, onBack }, when it is another scorecard than their own
 */
export default function Evaluation({ candidate, person, questions, isGeneral, teams, positions, mine, fill }) {
  const { interviewId } = candidate;
  const card = fill?.id;
  const team = fill?.team || person.team;
  const key = `${DRAFTS}${interviewId}-${person.id}-${team}`;
  const [start] = useState(() => {
    const draft = readDraft(key);
    return newerThan(draft, mine) ? draft : null;
  });
  const [form, setForm] = useState(() => fieldsOf(start || mine));
  const [changed, setChanged] = useState(Boolean(start));
  const [saved, setSaved] = useState(mine);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const typed = useRef(false);
  const sending = useRef(0);
  const sent = useRef(null);

  // What was typed on another device, or before a crash
  useEffect(() => {
    api(`/api/interview?action=draft&interviewId=${encodeURIComponent(interviewId)}${card ? `&card=${card}` : ''}`)
      .then(({ draft }) => {
        if (typed.current || !newerThan(draft, mine) || (start && start.at >= draft.at)) return;
        setForm(fieldsOf(draft));
        setChanged(true);
      })
      .catch(() => {});
    return () => clearTimeout(sending.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Saved on another device, or corrected in the admin panel
  useEffect(() => {
    setSaved(mine);
    if (!typed.current && mine && !changed) setForm(fieldsOf(mine));
  }, [mine?.at, mine?.isOther]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (change) => {
    const next = { ...form, ...change };
    typed.current = true;
    setForm(next);
    setChanged(true);
    setProblem('');
    writeDraft(key, { ...next, at: Date.now() });
    clearTimeout(sending.current);
    sending.current = setTimeout(() => {
      sent.current = post('draft', { interviewId, card, ...next }).catch(() => {});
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
      const out = await post('evaluate', { interviewId, card, ...form, marks });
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
      {fill && <button type="button" className="ivr-back" onClick={fill.onBack}><ArrowLeft aria-hidden="true" /> Back to the candidates</button>}
      <CandidateCard candidate={candidate} />
      <ScoreFields
        title={!isGeneral ? `${team} team scorecard` : fill ? `General scorecard of the ${team} head` : 'General scorecard'}
        note={isGeneral && `${candidate.name} did not choose ${team}, so the general questions are asked here.`}
        questions={questions} teams={teams} positions={positions} form={form} onChange={set}
      />
      {problem && <p className="ivr-problem" role="alert">{problem}</p>}
      {saved && !changed && saved.isOther && <p className="ivr-todo">The questions have changed since {saved.got} / {saved.max} was saved. Please fill in this scorecard. Until you save it, the earlier marks count.</p>}
      {saved && !changed && !saved.isOther && <p className="ivr-saved"><CheckCircle2 aria-hidden="true" /> {saved.byAdmin ? 'Changed by the recruitment team in the admin panel.' : fill ? `Saved by ${saved.by}.` : 'Saved.'} You can change it until the interview is finished.</p>}
      {saved && changed && !problem && <p className="ivr-todo">Your changes are not saved yet.</p>}
      <button type="submit" className="ivr-btn is-main is-wide" disabled={busy || (Boolean(saved) && !changed)}>
        {busy ? 'Saving...' : `${saved ? 'Update' : 'Save'} ${fill ? 'the' : 'my'} scorecard`}
      </button>
      <p className="ivr-small">{fill ? fill.note : 'Only you and the recruitment team in the admin panel can see this. They choose the final team and position.'}</p>
    </form>
  );
}
