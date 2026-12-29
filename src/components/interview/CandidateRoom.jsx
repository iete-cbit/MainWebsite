import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { dayOf, timeOf } from './candidateParts';
import InterviewRoom from './InterviewRoom';
import Lobby from './Lobby';
import { passwordRefused, post, report, useLive } from './useRoom';

const DASHBOARD = '/login';

/** Phones would turn the screen off, and with it this page. */
export function useScreenOn(on) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return undefined;
    let lock = null;
    let over = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible') return;
      lock = await navigator.wakeLock.request('screen').catch(() => null);
      if (over) lock?.release();
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', ask);
      lock?.release().catch(() => {});
    };
  }, [on]);
}

export function Message({ title, children, back = true }) {
  return (
    <div className="ivr-lobby">
      <div className="ivr-lobby-card" role="status">
        <h1>{title}</h1>
        {children}
        {back && <Link to={DASHBOARD} className="ivr-btn is-wide">Open my dashboard</Link>}
      </div>
    </div>
  );
}

const ENDS = {
  finished: ['Your interview is over', 'Thank you for coming! Your result will appear on your dashboard once the panel publishes it. You can close this page.'],
  missed: ['You did not join your interview', 'Contact the IETE team if you would like another time.'],
  over: ['Your interview time has passed', 'Contact the IETE team if you would like another time.'],
  none: ['You have no interview time', 'The recruitment team may have changed it. Your dashboard shows the new time once it is set.'],
};

/**
 * A candidate's interview: check the camera, enter the waiting room, and go in when a moderator admits
 * them. While they wait there is no connection to the call, and the server does not say where it is.
 */
export default function CandidateRoom({ id }) {
  const [here, setHere] = useState(false);
  const [choice, setChoice] = useState(null);
  const [call, setCall] = useState(null); // { visit, server, room, key }
  const [page] = useState(() => Math.random().toString(36).slice(2));
  const { view, problem } = useLive((seen, signal) => post('wait', { id, here, page, seen }, signal), [id, here]);
  const state = view?.state;
  const inside = useRef(false);
  inside.current = here;
  useScreenOn(here && ['waiting', 'early'].includes(state));

  useEffect(() => {
    if (state === 'admitted' && view.call) setCall({ visit: view.visit, ...view.call });
  }, [state, view]);

  // Nobody should be admitted who closed the page
  useEffect(() => {
    const leave = () => {
      if (inside.current) navigator.sendBeacon('/api/interview?action=leave', new Blob([JSON.stringify({ id, page })], { type: 'application/json' }));
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [id, page]);

  const stepOut = () => {
    setHere(false);
    post('leave', { id, page }).catch(() => {});
  };

  if (call) {
    const { visit, ...where } = call;
    return (
      <InterviewRoom
        key={`${where.server}/${where.room}/${visit}`}
        joined={{ call: where, name: view.name, title: 'Candidate', role: 'candidate' }}
        choice={choice}
        lock={{ key: where.key, onRefused: () => passwordRefused({ id, visit }) }}
        over={state !== 'admitted'}
        onJoined={(jid) => report('in', { id, visit, jid })}
        onLeave={() => {
          setCall(null);
          // They left by themself: back to the camera check, from where they can go in again
          if (state === 'admitted') stepOut();
        }}
        title="Your Executive Board interview"
        status={<span>With the interview panel</span>}
        help={(
          <>
            <p><strong>Is the call not working?</strong> Reload this page. You come straight back into your interview.</p>
            <button type="button" className="ivr-btn is-main" onClick={() => window.location.reload()}>Reload</button>
          </>
        )}
        offline={Boolean(problem) && !problem.status}
      />
    );
  }
  if (problem?.status === 404 || problem?.status === 401) {
    return <Message title="This interview was not found"><p>{problem.message} Sign in with the email your interview time was sent to.</p></Message>;
  }
  if (!view) return <div className="ivr-lobby"><p className="ivr-waiting" role="status"><Loader2 className="animate-spin" aria-hidden="true" /> {problem?.message || 'Loading...'}</p></div>;
  if (ENDS[state]) return <Message title={ENDS[state][0]}><p>{ENDS[state][1]}</p></Message>;

  const time = `${dayOf(view.slotAt)}, ${timeOf(view.slotAt)}`;
  if (here && state === 'early') {
    return (
      <Message title="Your interview has a new time">
        <p><strong>{time}</strong></p>
        <p>It was moved. You can close this page and come back then. The waiting room opens at {timeOf(view.opensAt)}.</p>
      </Message>
    );
  }
  if (here) {
    return (
      <Message title="You are in the waiting room" back={false}>
        <p>Your time is {time}. The panel lets candidates in one after the other, so you may go in a little earlier or later.</p>
        <p className="ivr-waiting"><Loader2 className="animate-spin" aria-hidden="true" /> {problem ? 'Connecting again...' : state === 'admitted' ? 'Opening the interview...' : 'Waiting for the panel to let you in'}</p>
        <p className="ivr-small">Keep this page open. You go in by yourself, and your camera and microphone start then.</p>
        <button type="button" className="ivr-text" onClick={stepOut}>Back to the camera check</button>
      </Message>
    );
  }
  return (
    <Lobby
      title="Your Executive Board interview"
      text={state === 'early' ? `${time}. The waiting room opens at ${timeOf(view.opensAt)}. You can check your camera and microphone now.` : `${time}. Check your camera and microphone, then enter the waiting room.`}
      joining={false}
      problem=""
      disabled={state === 'early'}
      joinLabel={state === 'admitted' ? 'Go back into the interview' : state === 'early' ? `Opens at ${timeOf(view.opensAt)}` : 'Enter waiting room'}
      onJoin={(picked) => {
        setChoice(picked);
        setHere(true);
      }}
    />
  );
}
