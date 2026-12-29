import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { readDraft, writeDraft } from '../../utils/draft';
import { Message, useScreenOn } from './CandidateRoom';
import GuestName, { NAME_NEEDED, useGuestName } from './GuestName';
import InterviewRoom from './InterviewRoom';
import Lobby from './Lobby';
import { passwordRefused, post, report, useLive } from './useRoom';

const PLACE = 'interview-guest';
const LINK = /^#key=(.+)$/;
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');

/** The key in the link, and who this guest is. Kept in this tab, and the key is taken out of the address. */
function useGuest() {
  // Another link, opened in this tab
  useEffect(() => {
    const again = () => LINK.test(window.location.hash) && window.location.reload();
    window.addEventListener('hashchange', again);
    return () => window.removeEventListener('hashchange', again);
  }, []);
  const [guest, setGuest] = useState(() => {
    const kept = readDraft(PLACE);
    const written = LINK.exec(window.location.hash)?.[1];
    if (written) window.history.replaceState(window.history.state, '', window.location.pathname);
    const now = { key: written || kept.key || '', id: kept.id || newId() };
    writeDraft(PLACE, now);
    return now;
  });
  const startAgain = () => {
    const next = { ...guest, id: newId() };
    writeDraft(PLACE, next);
    setGuest(next);
  };
  return [guest, startAgain];
}

/**
 * The interview room for a guest, such as an alumnus who wants to ask questions: type a name, ask to
 * join, and go in when a moderator lets them in. They stay while candidates come and go. The server never
 * tells this page anything about scorecards, marks or forms.
 */
export default function GuestRoom() {
  const [{ key, id }, startAgain] = useGuest();
  const [name, setName] = useGuestName();
  const [here, setHere] = useState(false);
  const [choice, setChoice] = useState(null);
  const [call, setCall] = useState(null); // { server, room, key }
  const [missing, setMissing] = useState('');
  const [page] = useState(newId);
  const { view, problem } = useLive((seen, signal) => post('guest', { key, id, name, here, page, seen }, signal), [key, id, here]);
  const state = view?.state;
  const mayGoIn = ['back', 'in'].includes(state);
  const inside = useRef(false);
  inside.current = here;
  useScreenOn(here && ['waiting', 'full'].includes(state));

  useEffect(() => {
    if (state === 'in') setCall(view.call);
  }, [state, view]);

  // Nobody should be let in who closed the page
  useEffect(() => {
    const leave = () => {
      if (inside.current) navigator.sendBeacon('/api/interview?action=guest-leave', new Blob([JSON.stringify({ id, page })], { type: 'application/json' }));
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [id, page]);

  const stepOut = () => {
    setHere(false);
    post('guest-leave', { id, page }).catch(() => {});
  };

  if (call) {
    const active = view.active;
    return (
      <InterviewRoom
        key={`${call.server}/${call.room}`}
        joined={{ call, name: view.name || name, title: 'Guest', role: 'visitor' }}
        choice={choice}
        lock={{ key: call.key, onRefused: () => passwordRefused({ key, id }) }}
        over={state !== 'in'}
        onJoined={(jid) => report('guest-in', { key, id, jid })}
        onLeave={() => {
          setCall(null);
          // They left by themself: back to the camera check, from where they can go in again
          if (state === 'in') stepOut();
        }}
        title="Interview room"
        status={<span>{active ? `${active.name} ${active.state === 'left' ? 'has left the call' : active.state === 'in' ? 'is in the room' : 'is coming in'}` : 'No candidate in the room'}</span>}
        leaveLabel="Leave the interview room"
        help={(
          <>
            <p><strong>Is the call not working?</strong> Reload this page, then press the button to go back in.</p>
            <button type="button" className="ivr-btn is-main" onClick={() => window.location.reload()}>Reload</button>
          </>
        )}
        offline={Boolean(problem) && !problem.status}
      />
    );
  }
  if (!view) return <div className="ivr-lobby"><p className="ivr-waiting" role="status"><Loader2 className="animate-spin" aria-hidden="true" /> {problem?.message || 'Loading...'}</p></div>;
  if (state === 'off') return <Message title="This link does not work any more" back={false}><p>Ask the person who sent it to you for a new one.</p></Message>;
  if (state === 'candidate') {
    return <Message title="You have an interview yourself"><p>So you cannot join the interviews as a guest. Your own interview opens from your dashboard.</p></Message>;
  }
  if (state === 'refused') {
    return (
      <Message title="You are not in the interview room" back={false}>
        <p>The panel did not let you in, or asked you to leave. If that was a mistake, you can ask again.</p>
        <button type="button" className="ivr-btn is-main is-wide" onClick={() => { setHere(false); startAgain(); }}>Ask again</button>
      </Message>
    );
  }
  if (here) {
    return (
      <Message title="Interview room" back={false}>
        <p>{state === 'full' ? 'There are many guests already. You can ask as soon as there is room for one more.' : 'The panel sees your name and lets you in. That may take a while if they are not there yet.'}</p>
        <p className="ivr-waiting"><Loader2 className="animate-spin" aria-hidden="true" /> {problem ? 'Connecting again...' : mayGoIn ? 'Opening the interview room...' : 'Waiting for the panel to let you in'}</p>
        <p className="ivr-small">Keep this page open. You go in by yourself, and your camera and microphone start then.</p>
        <button type="button" className="ivr-text" onClick={stepOut}>Back to the camera check</button>
      </Message>
    );
  }
  return (
    <Lobby
      title="Executive Board interviews"
      text="You are invited as a guest. In the call you can talk with the panel and the candidates, who come in one after the other."
      joining={false}
      problem={missing}
      joinLabel={mayGoIn ? 'Go back into the interview room' : 'Ask to join'}
      onJoin={(picked) => {
        if (!mayGoIn && !/[\p{L}\p{N}]/u.test(name)) {
          setMissing(NAME_NEEDED);
          return;
        }
        setChoice(picked);
        setHere(true);
      }}
    >
      {!mayGoIn && <GuestName value={name} onChange={(next) => { setName(next); setMissing(''); }} />}
    </Lobby>
  );
}
