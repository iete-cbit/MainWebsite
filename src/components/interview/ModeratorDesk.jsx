import React, { useState } from 'react';
import { CheckCircle2, CircleDashed, Loader2, UserCheck, UserX } from 'lucide-react';
import { useNow } from '../../utils/useEvents';
import { timeOf } from './candidateParts';
import { post } from './useRoom';

// Someone who just joined may not have told the server who they are yet
const UNKNOWN_AFTER = 20000;

/** For the moderator: who is in the room, whose marks are still missing, and who waits outside. */
export default function ModeratorDesk({ room, people, remove }) {
  const { active, queue, known, out } = room;
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const now = useNow(5000);

  const run = async (key, action, body) => {
    setBusy(key);
    setProblem('');
    try {
      await post(action, body);
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy('');
    }
  };

  const waiting = queue.filter((q) => q.here);
  const absent = queue.filter((q) => !q.here);
  const missing = active?.heads.filter((h) => !h.saved) || [];
  const isIn = active?.state === 'in';
  const strangers = people.filter((p) => !known.includes(p.id) && !out.includes(p.id) && now - p.since > UNKNOWN_AFTER);

  return (
    <div className="ivr-desk">
      {problem && <p className="ivr-problem" role="alert">{problem}</p>}
      {strangers.map((p) => (
        <div key={p.id} className="ivr-problem ivr-stranger" role="alert">
          <p><strong>{p.name || 'Someone without a name'}</strong> is in the call, but is not on the panel and was not admitted.</p>
          <button type="button" className="ivr-btn" onClick={() => remove(p.id)}><UserX aria-hidden="true" /> Remove</button>
        </div>
      ))}

      {active && (
        <section>
          <h3>{isIn ? 'In the room now' : 'Coming in'}</h3>
          <p className="ivr-desk-name"><strong>{active.name}</strong> <small>{active.slotAt && timeOf(active.slotAt)}</small></p>
          {isIn ? (
            <>
              <ul className="ivr-heads" aria-label="Evaluations">
                {active.heads.map((h) => (
                  <li key={h.team} className={h.saved ? 'is-saved' : ''}>
                    {h.saved ? <CheckCircle2 aria-hidden="true" /> : <CircleDashed aria-hidden="true" />}
                    <span>{h.team} <small>{h.name}</small></span>
                    <b>{h.saved ? 'Saved' : 'Not saved'}</b>
                  </li>
                ))}
              </ul>
              <button type="button" className="ivr-btn is-main is-wide" disabled={Boolean(busy) || missing.length > 0} onClick={() => run('finish', 'finish', { interviewId: active.interviewId })}>
                <UserCheck aria-hidden="true" /> {busy === 'finish' ? 'Finishing...' : 'Finish Interview'}
              </button>
              <p className="ivr-small">
                {missing.length
                  ? `Waiting for ${missing.length === 1 ? '1 head' : `${missing.length} heads`} to save: ${missing.map((h) => h.team).join(', ')}.`
                  : 'All evaluations are saved. The candidate leaves the call and everyone else stays.'}
              </p>
            </>
          ) : (
            <p className="ivr-waiting"><Loader2 className="animate-spin" aria-hidden="true" /> Their call is opening. This takes a few seconds.</p>
          )}
          {!active.here && <p className="ivr-todo">Their page is closed or offline. When they open it again they can go straight back in.</p>}
          <button
            type="button" className="ivr-text" disabled={Boolean(busy)}
            onClick={() => window.confirm(`Send ${active.name} back to the waiting room? The interview is not finished then, and marks that are saved stay.`) && run('back', 'back', { interviewId: active.interviewId })}
          >
            Send back to the waiting room
          </button>
        </section>
      )}

      <section>
        <h3>Waiting room ({waiting.length})</h3>
        {active && waiting.length > 0 && <p className="ivr-small">You can admit the next candidate after this interview.</p>}
        {!waiting.length && <p className="ivr-small">Nobody is waiting. Candidates appear here by themself, from 10 minutes before their time.</p>}
        {waiting.length > 0 && (
          <ul className="ivr-queue">
            {waiting.map((q, i) => (
              <li key={q.id}>
                <div><strong>{q.name}</strong><small>{timeOf(q.slotAt)} · Waiting</small></div>
                <button type="button" className={`ivr-btn${!active && i === 0 ? ' is-main' : ''}`} disabled={Boolean(active) || Boolean(busy)} onClick={() => run(q.id, 'admit', { id: q.id })} aria-label={`Admit ${q.name}`}>
                  {busy === q.id ? 'Admitting...' : 'Admit Candidate'}
                </button>
              </li>
            ))}
          </ul>
        )}
        {absent.length > 0 && (
          <>
            <h4>Not here yet</h4>
            <ul className="ivr-queue is-absent">
              {absent.map((q) => <li key={q.id}><div><strong>{q.name}</strong><small>{timeOf(q.slotAt)} · Scheduled</small></div></li>)}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
