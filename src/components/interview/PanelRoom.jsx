import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { CandidateCard } from './candidateParts';
import Evaluation from './Evaluation';
import InterviewRoom, { TimeLeft } from './InterviewRoom';
import Lobby, { savedChoice } from './Lobby';
import ModeratorDesk from './ModeratorDesk';
import { post, report } from './useRoom';

/** Help for a call that does not open. Only a moderator can move everyone to a new one. */
function CallHelp({ moderator }) {
  const [problem, setProblem] = useState('');
  const renew = () =>
    window.confirm('Open a new call? Everyone in the room, also the candidate, moves to it by themself. Marks are not lost.') &&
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
 * The interview room for the panel. They join once and stay: candidates come and go, and what is shown
 * beside the video follows the candidate who is in the room, while the video itself is never touched.
 */
export default function PanelRoom({ home, room, problem, onLeave }) {
  const { person, form, teams, positions } = home;
  // After a refresh the browser may block the sound until something is pressed, so not then
  const [choice, setChoice] = useState(useLocation().state?.join === true && navigator.userActivation?.hasBeenActive !== false ? savedChoice : null);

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
  const side = ({ people, remove }) => (
    <>
      {moderator && <ModeratorDesk room={room} people={people} remove={remove} />}
      {isIn && person.isHead && (
        <Evaluation key={active.interviewId} candidate={active} person={person} questions={form} teams={teams} positions={positions} mine={room.mine} />
      )}
      {isIn && !person.isHead && <CandidateCard key={active.interviewId} candidate={active} open={!moderator} />}
      {!isIn && !moderator && (
        <div className="ivr-nobody" role="status">
          <h2>{active ? `${active.name} is coming in` : 'No candidate in the room'}</h2>
          <p>{person.isHead ? 'Your evaluation form opens here by itself as soon as the candidate has joined.' : 'The candidate\'s details appear here by themself as soon as they have joined.'}</p>
        </div>
      )}
    </>
  );
  return (
    <InterviewRoom
      key={`${call.server}/${call.room}`}
      joined={{ call, name: person.name, title: person.title, role: person.isHead ? 'head' : 'panel' }}
      choice={choice}
      lock={{ key: call.key, keeper: true, out: room.out }}
      onJoined={(jid) => report('here', { jid })}
      onLeave={onLeave}
      title={isIn ? `Interview: ${active.name}` : 'Interview room'}
      status={isIn ? <TimeLeft slotAt={active.joinedAt} minutes={active.minutes} /> : <span>{active ? `${active.name} is coming in` : 'No candidate in the room'}</span>}
      leaveLabel="Leave the interview room"
      side={side}
      sideLabel={moderator ? 'Candidates' : person.isHead ? 'Evaluate' : 'Candidate'}
      help={<CallHelp moderator={moderator} />}
      offline={Boolean(problem) && !problem.status}
      stacked
    />
  );
}
