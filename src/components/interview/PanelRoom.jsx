import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import Evaluation, { EmptyCard } from './Evaluation';
import InterviewRoom, { TimeLeft } from './InterviewRoom';
import Lobby, { savedChoice } from './Lobby';
import ModeratorDesk from './ModeratorDesk';
import SharedCard from './SharedCard';
import { passwordRefused, post, report } from './useRoom';

/** Help for a call that does not open. Only a moderator can move everyone to a new one. */
function CallHelp({ moderator }) {
  const [problem, setProblem] = useState('');
  const renew = () =>
    window.confirm('Open a new call? Everyone in the room, also the candidate, moves to it automatically. Marks are not lost.') &&
    post('new-call').catch((err) => setProblem(err.message));
  return (
    <>
      <p>
        <strong>Is the call not working?</strong> Reload this page first. You come back to the same interview, with your marks.{' '}
        {moderator ? 'If it fails for everyone, open a new call.' : 'If it fails for everyone, the moderator can open a new call.'}
      </p>
      <button type="button" className="ivr-btn is-main" onClick={() => window.location.reload()}>Reload</button>
      {moderator && <button type="button" className="ivr-btn" onClick={renew}>New call for everyone</button>}
      {problem && <p className="ivr-problem" role="alert">{problem}</p>}
    </>
  );
}

/**
 * The interview room for the panel. They join once and stay: candidates come and go, and the scorecard
 * beside the video follows the candidate who is in the room, while the video itself is never touched. Which
 * questions it has depends on the teams that candidate chose, so they come with the room.
 * It can be filled in from the moment they are let in until the moderator finishes the interview.
 */
export default function PanelRoom({ home, room, problem, onEnter, onLeave }) {
  const { person, form, teams, positions } = home;
  const [tab, setTab] = useState('desk'); // moderators: 'desk' | 'card'
  const [filling, setFilling] = useState(null); // { interviewId, id }: a scorecard that is not their own
  // After a refresh the browser may block the sound until something is pressed, so not then
  const [choice, setChoice] = useState(useLocation().state?.join === true && navigator.userActivation?.hasBeenActive !== false ? savedChoice : null);
  useEffect(() => {
    if (choice) onEnter();
  }, [choice]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!choice) {
    return (
      <Lobby
        title="Interview room"
        text="You join once and stay for all interviews. Candidates come in one after the other."
        problem={problem?.message}
        joining={false}
        joinLabel="Join interview room"
        onJoin={setChoice}
        onBack={onLeave}
      />
    );
  }
  if (!room) return <div className="ivr-lobby"><p className="ivr-waiting" role="status"><Loader2 className="animate-spin" aria-hidden="true" /> {problem?.message || 'Opening the interview room...'}</p></div>;

  const { active, moderator, call } = room;
  const isIn = active?.state === 'in';
  const about = { person, questions: active ? room.form : form, teams, positions, mine: room.mine };
  const key = active?.interviewId || 'nobody';
  const keyOf = (card) => `${key} ${card.isGeneral ? 'general' : 'team'}`;
  const card = !person.isHead
    ? <SharedCard key={key} candidate={active} shared={room.shared} {...about} />
    : active ? <Evaluation key={keyOf(room)} candidate={active} isGeneral={room.isGeneral} {...about} /> : <EmptyCard {...about} />;
  const toFill = filling && filling.interviewId === active?.interviewId ? active.cards.find((c) => c.fill?.id === filling.id) : null;
  // A moderator has two things to do. Both stay in the page, so nothing that is typed gets lost.
  const side = ({ people, remove }) => (moderator ? (
    <>
      <div className="ivr-side-tabs" role="group" aria-label="Show">
        <button type="button" className={tab === 'desk' ? 'is-on' : ''} aria-pressed={tab === 'desk'} onClick={() => setTab('desk')}>Candidates{room.guests.some((g) => !g.isIn) && <small> guest waiting</small>}</button>
        <button type="button" className={tab === 'card' ? 'is-on' : ''} aria-pressed={tab === 'card'} onClick={() => setTab('card')}>Scorecard{active && !room.mine && <small> not saved</small>}</button>
      </div>
      <div hidden={tab !== 'desk' || Boolean(toFill)}><ModeratorDesk room={room} people={people} remove={remove} onFill={(id) => setFilling({ interviewId: active.interviewId, id })} /></div>
      {toFill && (
        <div hidden={tab !== 'desk'}>
          <Evaluation
            key={`${keyOf(toFill.fill)} ${toFill.fill.id}`} candidate={active} person={person} teams={teams} positions={positions}
            questions={toFill.fill.form} isGeneral={toFill.fill.isGeneral} mine={toFill.fill.mine}
            fill={{ id: toFill.fill.id, team: toFill.team, note: room.fillNote, onBack: () => setFilling(null) }}
          />
        </div>
      )}
      <div hidden={tab !== 'card'}>{card}</div>
    </>
  ) : card);
  return (
    <InterviewRoom
      key={`${call.server}/${call.room}`}
      joined={{ call, name: person.name, title: person.title, role: person.isHead ? 'head' : 'panel' }}
      choice={choice}
      lock={{ key: call.key, keeper: true, out: room.out, onRefused: () => passwordRefused() }}
      onJoined={(jid) => report('here', { jid })}
      onLeave={onLeave}
      title={active ? `Interview: ${active.name}` : 'Interview room'}
      status={isIn ? <TimeLeft slotAt={active.joinedAt} minutes={active.minutes} /> : <span>{!active ? 'No candidate in the room' : active.state === 'left' ? 'The candidate has left the call' : 'Coming in...'}</span>}
      leaveLabel="Leave the interview room"
      side={side}
      sideLabel={moderator ? 'Candidates' : 'Scorecard'}
      help={<CallHelp moderator={moderator} />}
      offline={Boolean(problem) && !problem.status}
      stacked
    />
  );
}
