import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleDashed, Copy, Link2, UserCheck, Video } from 'lucide-react';
import { api } from '../../utils/api';
import { guestPath, isChair } from '../../utils/interviewPanel';
import { dayNumber } from '../../utils/interviewPlan';
import { Badge, Button, FormActions, Task } from './AdminUI';
import { lastChange } from './AutoTimes';
import GuestLink from './GuestLink';
import { useAddress } from './QrCodes';
import { fmtTime } from './memberHelpers';

const LOOK_EVERY = 5000;
// The list is big, and the scorecards are often saved within a minute
const TELL_EVERY = 15000;

/**
 * Who is in the interview room and who waits, up to date while this page is open. `onChange` hears when
 * an interview starts or is finished, an evaluation was saved, or times changed by themselves, because the
 * list has changed then.
 * With a new `list` it looks again at once, as the admin may have taken someone out of the room.
 */
export function useInterviewRoom(on, onChange, list) {
  const [room, setRoom] = useState(null);
  const tell = useRef(onChange);
  tell.current = onChange;
  const before = useRef('');
  const told = useRef(0);
  useEffect(() => {
    if (!on) return undefined;
    let current = true;
    const look = async () => {
      if (document.visibilityState !== 'visible') return;
      const next = await api('/api/admin?action=interview-room').catch(() => null);
      if (!current || !next) return;
      const { active } = next;
      const now = [next.times.moved?.at, active ? `${active.interviewId} ${active.cards.filter((c) => c.saved).map((c) => c.team)}` : 'nobody'].join(' ');
      if (!before.current) before.current = now;
      else if (before.current !== now && Date.now() - told.current > TELL_EVERY) {
        told.current = Date.now();
        before.current = now;
        tell.current();
      }
      setRoom(next);
    };
    look();
    const timer = setInterval(look, LOOK_EVERY);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [on, list]);
  return room;
}

function ChooseModerators({ panel, chosen, busy, onSave, onCancel }) {
  const [ids, setIds] = useState(chosen);
  return (
    <form className="adm-room-mods" onSubmit={(e) => { e.preventDefault(); onSave(ids); }}>
      <p className="adm-muted">Moderators let candidates in from the waiting room and finish each interview. {panel.some(isChair) ? 'The Chairperson and the Vice Chairperson always can.' : 'Tick two, so there is always someone.'}</p>
      <div className="adm-room-ticks">
        {panel.map((p) => (
          <label key={p.id} className="adm-check">
            <input type="checkbox" checked={isChair(p) || ids.includes(p.id)} disabled={isChair(p)} onChange={(e) => setIds(e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id))} />
            <span>{p.name} <small className="adm-muted">{p.title}</small></span>
          </label>
        ))}
      </div>
      <FormActions onCancel={onCancel}>
        <Button type="submit" variant="primary" disabled={busy || !ids.length}>Save moderators</Button>
      </FormActions>
    </form>
  );
}

const invitation = (address) =>
  `You are invited to the Executive Board interviews of CBIT IETE, to meet the candidates and ask them questions.\n\nOpen this link, type your name and press Ask to join:\n${address}\n\nThe interview panel then lets you in. Please allow the camera and microphone.`;

/** The one call for all interviews: its links, its moderators, and what is happening in it now. */
export default function InterviewRoomCard({ room, panel, busy, runIv, showToast }) {
  const [open, setOpen] = useState(''); // 'guests' | 'moderators'
  const toggle = (part) => setOpen(open === part ? '' : part);
  const address = useAddress('/interview/room');
  const { active, queue = [], moderators = [], guestKey = '', guests = [] } = room || {};
  const guestNames = (isIn) => guests.filter((g) => g.isIn === isIn).map((g) => g.name).join(', ');
  const waiting = queue.filter((q) => q.here);
  const moved = room?.times.moved;
  const names = panel.filter((p) => moderators.includes(p.id)).map((p) => p.name);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      showToast('Link copied. It only opens for the panel, after they sign in.');
    } catch {
      window.prompt('Copy this link:', address);
    }
  };
  return (
    <div className="adm-card">
      <Task
        title="Interview room"
        text={(
          <>
            One call for all interviews. {names.length ? <><strong>{names.join(', ').replace(/, ([^,]+)$/, ' and $1')}</strong> {names.length === 1 ? 'lets' : 'let'} the candidates in, one after the other.</> : 'A moderator lets the candidates in, one after the other.'}
            {room && ' '}{room && <span className="adm-muted">Meeting ID {room.meetingId}</span>}
          </>
        )}
        warnings={[room && !names.length && 'Nobody is a moderator yet. Choose one under Moderators.']}
      >
        <Button icon={Copy} onClick={copy}>Panel link</Button>
        <Button icon={Link2} aria-expanded={open === 'guests'} disabled={!room} onClick={() => toggle('guests')}>Guest link</Button>
        <Button icon={UserCheck} aria-expanded={open === 'moderators'} disabled={!room} onClick={() => toggle('moderators')}>Moderators</Button>
        <a href="/interview/room" target="_blank" rel="noreferrer" className="adm-btn adm-btn--primary"><Video aria-hidden="true" /> Open room</a>
      </Task>
      {open === 'guests' && room && (
        <div className="adm-room-mods">
          <GuestLink
            path={guestKey && guestPath(guestKey)}
            name="the interviews"
            offer="For alumni and others who want to ask the candidates questions. They need no account, and a moderator lets each of them in."
            text="Whoever opens it types their name and asks to join. They come in when a moderator presses “Let in”, and stay while the candidates come and go. They never see scorecards, marks or forms."
            note="It works for all interviews of this round until you turn it off, so tell them the day and time yourself. In the call, their name ends with “(Guest)”. Candidates cannot use it while they are signed in."
            words={invitation}
            busy={Boolean(busy)}
            showToast={showToast}
            onMake={() => runIv('guests', 'guest-link', { on: true }, 'The link for guests is ready.')}
            onStop={() => window.confirm('Turn off this link? Nobody can join with it any more, and guests who are in the call have to leave it. You can make a new link later.') && runIv('guests', 'guest-link', { on: false }, 'The link for guests is off.')}
          />
        </div>
      )}
      {open === 'moderators' && (
        <ChooseModerators
          panel={panel}
          chosen={moderators}
          busy={Boolean(busy)}
          onCancel={() => setOpen('')}
          onSave={async (ids) => {
            if (await runIv('moderators', 'settings', { settings: { moderators: ids } }, 'Moderators saved.')) setOpen('');
          }}
        />
      )}
      {moved && dayNumber(moved.at) === dayNumber(Date.now()) && <p className="adm-muted">Times changed by themselves: {lastChange(moved)}.</p>}
      {guestNames(false) && <p className="adm-muted">Asking to join as a guest: {guestNames(false)}. A moderator lets them in, in the interview room.</p>}
      {guestNames(true) && <p className="adm-muted">Guests in the call: {guestNames(true)}.</p>}
      {room && !active && !waiting.length && !guests.length && <p className="adm-muted">Nobody is in the room or waiting right now.</p>}
      {room && (active || waiting.length > 0) && (
        <div className="adm-room-now">
          <div>
            <h4 className="adm-section-title">In progress</h4>
            {active ? (
              <>
                <p><strong>{active.name}</strong> <span className="adm-muted">{active.state === 'in' ? `since ${fmtTime(active.joinedAt)}` : active.state === 'left' ? 'has left, the panel decides the scores' : 'is coming in'}</span></p>
                <div className="adm-badges">
                  {active.cards.map((c) => (
                    <Badge key={c.team} tone={c.saved ? 'ok' : 'wait'} icon={c.saved ? CheckCircle2 : CircleDashed}>{c.team} {c.saved ? 'saved' : 'not saved'}</Badge>
                  ))}
                </div>
                <p className="adm-muted">Interview ID {active.interviewId}</p>
              </>
            ) : <p className="adm-muted">No candidate is in the room.</p>}
          </div>
          <div>
            <h4 className="adm-section-title">Waiting room ({waiting.length})</h4>
            {waiting.length ? (
              <ul className="adm-room-queue">{waiting.map((q) => <li key={q.id}><b>{fmtTime(q.slotAt)}</b> {q.name}</li>)}</ul>
            ) : <p className="adm-muted">Nobody is waiting.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
