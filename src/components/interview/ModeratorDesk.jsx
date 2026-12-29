import React, { useState } from 'react';
import { CheckCircle2, CircleDashed, Loader2, LogOut, UserCheck, UserX } from 'lucide-react';
import { useNow } from '../../utils/useEvents';
import { dayOf, timeOf, when } from './candidateParts';
import { post } from './useRoom';

// Someone who just joined may not have told the server who they are yet
const UNKNOWN_AFTER = 20000;

/**
 * For the moderator: who is in the room, which scorecards are still missing, and who waits outside.
 * onFill(cardId) opens one of those with `fill`, which the server only sends to some of them.
 */
export default function ModeratorDesk({ room, people, remove, onFill }) {
  const { active, queue, guests, known, out } = room;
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
  const asking = guests.filter((g) => !g.isIn);
  const inside = guests.filter((g) => g.isIn);
  const missing = active?.cards.filter((c) => !c.saved) || [];
  const canFill = Boolean(active?.cards.some((c) => c.fill));
  // Their own is worth waiting for
  const begun = active?.cards.filter((c) => c.saved && c.fill?.isStarted).map((c) => c.name) || [];
  const isIn = active?.state === 'in';
  const hasLeft = active?.state === 'left';
  const today = dayOf(now);
  // Someone may come in on another day than their own
  const timeFor = (slotAt) => (dayOf(slotAt) === today ? timeOf(slotAt) : when(slotAt, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }));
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

      {asking.map((g) => (
        <div key={g.id} className="ivr-knock" role="status">
          <p><strong>{g.name}</strong> wants to join as a guest.</p>
          <div>
            <button type="button" className="ivr-btn is-main" disabled={Boolean(busy)} onClick={() => run(g.id, 'let-guest-in', { id: g.id })}>{busy === g.id ? 'One moment...' : 'Let in'}</button>
            <button type="button" className="ivr-btn" disabled={Boolean(busy)} onClick={() => run(`no ${g.id}`, 'guest-out', { id: g.id })}>Do not let in</button>
          </div>
        </div>
      ))}

      {active && (
        <section>
          <h3>{isIn ? 'In the room now' : hasLeft ? 'Has left the call' : 'Coming in'}</h3>
          <p className="ivr-desk-name"><strong>{active.name}</strong> <small>{active.slotAt && timeFor(active.slotAt)}</small></p>
          {!isIn && !hasLeft && <p className="ivr-waiting"><Loader2 className="animate-spin" aria-hidden="true" /> Their call is opening. This takes a few seconds.</p>}
          <ul className={`ivr-heads${canFill ? ' can-fill' : ''}`} aria-label="Scorecards">
            {active.cards.map((c) => (
              <li key={c.team} className={c.saved && !c.fill?.isStarted ? 'is-saved' : ''}>
                {c.saved ? <CheckCircle2 aria-hidden="true" /> : <CircleDashed aria-hidden="true" />}
                <span>{c.team} <small>{c.name}</small></span>
                <b>{c.fill?.isStarted ? 'Started' : c.fill?.mine ? 'Filled in' : c.saved ? 'Saved' : 'Not saved'}</b>
                {c.fill && <button type="button" className="ivr-btn" onClick={() => onFill(c.fill.id)} aria-label={`${c.fill.mine ? 'Change' : 'Fill in'} the ${c.team} scorecard`}>{c.fill.mine ? 'Change' : 'Fill in'}</button>}
              </li>
            ))}
          </ul>
          {isIn && missing.length > 0 && (
            <button
              type="button" className="ivr-btn is-wide" disabled={Boolean(busy)}
              onClick={() => window.confirm(`Let ${active.name} leave the call? You can then talk about the scores. All scorecards stay open.${inside.length ? ` Guests stay in the call and hear you: ${inside.map((g) => g.name).join(', ')}.` : ''}`) && run('let-leave', 'let-leave', { interviewId: active.interviewId })}
            >
              <LogOut aria-hidden="true" /> {busy === 'let-leave' ? 'One moment...' : 'Let the candidate leave'}
            </button>
          )}
          {(isIn || hasLeft) && (
            <>
              <button type="button" className="ivr-btn is-main is-wide" disabled={Boolean(busy) || missing.length > 0}
                onClick={() => (!begun.length || window.confirm(`Not saved yet, but started: the scorecard of ${begun.join(' and ')}. Finish without it?`)) && run('finish', 'finish', { interviewId: active.interviewId })}
              >
                <UserCheck aria-hidden="true" /> {busy === 'finish' ? 'Finishing...' : 'Finish Interview'}
              </button>
              <p className="ivr-small">
                {missing.length
                  ? `Still to be saved: ${missing.map((c) => c.team).join(', ')}.${isIn ? ' To talk about the scores alone, let the candidate leave first.' : ''}`
                  : `All scorecards are saved.${isIn ? ' The candidate leaves the call and everyone else stays.' : ''}`}
              </p>
            </>
          )}
          {!active.here && !hasLeft && <p className="ivr-todo">Their page is closed or offline. When they open it again they can go straight back in.</p>}
          <button
            type="button" className="ivr-text" disabled={Boolean(busy)}
            onClick={() => window.confirm(`${hasLeft ? 'Bring' : 'Send'} ${active.name} back to the waiting room? The interview is not finished then, and marks that are saved stay.`) && run('back', 'back', { interviewId: active.interviewId })}
          >
            {hasLeft ? 'Bring' : 'Send'} back to the waiting room
          </button>
        </section>
      )}

      <section>
        <h3>Waiting room ({waiting.length})</h3>
        {active && waiting.length > 0 && <p className="ivr-small">You can admit the next candidate after this interview.</p>}
        {!waiting.length && <p className="ivr-small">Nobody is waiting. Candidates can come in as soon as the first interview of the day starts, and appear here by themselves.</p>}
        {waiting.length > 0 && (
          <ul className="ivr-queue">
            {waiting.map((q, i) => (
              <li key={q.id}>
                <div><strong>{q.name}</strong><small>{timeFor(q.slotAt)} · Waiting</small></div>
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
              {absent.map((q) => <li key={q.id}><div><strong>{q.name}</strong><small>{timeFor(q.slotAt)} · Scheduled</small></div></li>)}
            </ul>
          </>
        )}
      </section>

      {inside.length > 0 && (
        <section>
          <h3>Guests in the call ({inside.length})</h3>
          <p className="ivr-small">They hear and see everything in the call, but never the scorecards.</p>
          <ul className="ivr-queue">
            {inside.map((g) => (
              <li key={g.id}>
                <div><strong>{g.name}</strong></div>
                <button
                  type="button" className="ivr-btn" disabled={Boolean(busy)} aria-label={`Remove ${g.name}`}
                  onClick={() => window.confirm(`Remove ${g.name} from the call? They can only come back if you let them in again.`) && run(g.id, 'guest-out', { id: g.id })}
                >
                  {busy === g.id ? 'Removing...' : 'Remove'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
