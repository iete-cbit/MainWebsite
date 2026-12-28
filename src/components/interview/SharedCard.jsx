import React, { useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, CheckCircle2, PencilLine } from 'lucide-react';
import { CandidateCard } from './candidateParts';
import ScoreFields, { NoCandidate, fieldsOf } from './ScoreFields';
import { post } from './useRoom';

/**
 * The one scorecard of everyone on the panel who is not a team head. All of them see it live, and one of
 * them writes on it: at first the Chairperson or Vice Chairperson, who can hand it to anyone of them
 * during the call. Use it with the Interview ID as its key: marks must never move on to the next candidate.
 * mine: what is saved   shared: { holder, others, canTake, draft }, see interviewRoom.js
 */
export default function SharedCard({ candidate, person, questions, teams, positions, mine, shared }) {
  const { holder, others, canTake, draft } = shared;
  const interviewId = candidate?.interviewId;
  const writes = holder.id === person.id;
  const [edit, setEdit] = useState(null); // what this person has typed
  const [changed, setChanged] = useState(false);
  const [own, setOwn] = useState(null); // just saved here, before the room says so
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const timer = useRef(0);
  const next = useRef(null);
  const sent = useRef(Promise.resolve());

  const saved = own || mine;
  const typed = draft && !(saved && draft.at <= Date.parse(saved.at)) ? draft : null;
  const form = edit || fieldsOf(typed || saved);
  const unsaved = edit ? changed : Boolean(typed);

  useEffect(() => setOwn(null), [mine?.at]);
  // From here on somebody else writes, or the admin has corrected it
  useEffect(() => {
    if (!writes || !changed) setEdit(null);
    if (writes) return;
    clearTimeout(timer.current);
    setChanged(false);
    setChoosing(false);
  }, [writes, changed, saved?.at]);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** One after the other, and always only the newest. */
  const send = () => {
    clearTimeout(timer.current);
    sent.current = sent.current.then(() => {
      const now = next.current;
      next.current = null;
      return now && post('draft', { interviewId, ...now }).catch(() => {});
    });
    return sent.current;
  };
  const set = (change) => {
    next.current = { ...form, ...change };
    setEdit(next.current);
    setChanged(true);
    setProblem('');
    clearTimeout(timer.current);
    timer.current = setTimeout(send, 600);
  };

  const run = async (what, work) => {
    setBusy(what);
    setProblem('');
    try {
      await send();
      await work();
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy('');
    }
  };
  const save = (e) => {
    e.preventDefault();
    if (!form.team) {
      setProblem('Choose the team that suits this candidate best.');
      return;
    }
    run('save', async () => {
      const marks = Object.fromEntries(questions.map((q) => [q.id, form.marks[q.id]]));
      setOwn((await post('evaluate', { interviewId, ...form, marks })).mine);
      setChanged(false);
    });
  };
  const handTo = (to) =>
    run('hand', async () => {
      // Whoever goes on must find everything that was typed
      if (writes && edit && changed) await post('draft', { interviewId, ...edit });
      await post('hand-over', { to });
      setChoosing(false);
    });

  return (
    <form className="ivr-eval" onSubmit={save}>
      {candidate ? <CandidateCard candidate={candidate} /> : <NoCandidate />}
      <div className={`ivr-pen${writes ? ' is-mine' : ''}`}>
        <p role="status">
          <PencilLine aria-hidden="true" />
          {writes ? <span><strong>You fill in this scorecard.</strong> The others see it live.</span> : <span><strong>{holder.name}</strong> fills in this scorecard. You see it live.</span>}
        </p>
        {writes && others.length > 0 && (
          <button type="button" className="ivr-btn is-wide" disabled={Boolean(busy)} aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
            <ArrowRightLeft aria-hidden="true" /> {choosing ? 'Keep it' : 'Hand over to someone else'}
          </button>
        )}
        {writes && choosing && (
          <ul aria-label="Hand over to">
            {others.map((p) => (
              <li key={p.id}><button type="button" className="ivr-btn is-wide" disabled={Boolean(busy)} onClick={() => handTo(p.id)}><span>{p.name}<small>{p.title}</small></span></button></li>
            ))}
          </ul>
        )}
        {canTake && (
          <button
            type="button" className="ivr-btn is-wide" disabled={Boolean(busy)}
            onClick={() => window.confirm(`${holder.name} fills in the scorecard now. Take it over? What is typed so far stays.`) && handTo(person.id)}
          >
            <ArrowRightLeft aria-hidden="true" /> Take over
          </button>
        )}
      </div>
      <ScoreFields title={`${person.card} scorecard`} questions={questions} teams={teams} positions={positions} form={form} onChange={writes && candidate ? set : undefined} />
      {problem && <p className="ivr-problem" role="alert">{problem}</p>}
      {saved && !unsaved && (
        <p className="ivr-saved">
          <CheckCircle2 aria-hidden="true" /> {saved.byAdmin ? 'Changed by the recruitment team in the admin panel.' : `Saved by ${saved.by}.`}{writes && ' You can change it until the interview is finished.'}
        </p>
      )}
      {candidate && unsaved && !problem && <p className="ivr-todo">{saved ? 'The newest changes are not saved yet.' : 'Not saved yet.'}</p>}
      {writes && candidate && (
        <button type="submit" className="ivr-btn is-main is-wide" disabled={Boolean(busy) || (Boolean(saved) && !unsaved)}>
          {busy === 'save' ? 'Saving...' : saved ? 'Update the scorecard' : 'Save the scorecard'}
        </button>
      )}
      <p className="ivr-small">Only the Core Committee members who share this scorecard and the recruitment team in the admin panel can see it. Team heads have their own.</p>
    </form>
  );
}
