import React, { useEffect, useState } from 'react';
import { ClipboardList, ExternalLink, LifeBuoy, Loader2, LogOut, Users, WifiOff, X } from 'lucide-react';
import { useNow } from '../../utils/useEvents';
import { callAddress, useCallWindow } from './useCallWindow';

export function TimeLeft({ slotAt, minutes }) {
  const now = useNow(5000);
  const start = new Date(slotAt).getTime();
  const left = Math.ceil((start + minutes * 60000 - now) / 60000);
  if (now < start) return <span>Starts at {new Date(start).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}</span>;
  return <span className={left <= 2 ? 'is-late' : ''}>{left > 0 ? `${left} min left` : 'Time is up'}</span>;
}

function BackupHelp({ phase, open, backup }) {
  return (
    <>
      <p><strong>{phase === 'slow' && !open ? 'Is the call not opening?' : 'Does the call not work?'}</strong> Reload this page first. If it fails for everyone, all of you can meet in the backup call.</p>
      <button type="button" className="ivr-btn is-main" onClick={() => window.location.reload()}>Reload</button>
      {backup && <a className="ivr-btn" href={backup} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" /> Backup call</a>}
    </>
  );
}

/**
 * A live call in our page: the interview room, or an online meeting.
 * side      what is shown beside the video, or a function that makes it from { people, remove }
 * lock      see useCallWindow
 * over      hang up now: the candidate's interview is finished
 * onJoined  hears who this person is in the call
 * stacked   on phones the side is below the video instead of over it
 */
export default function InterviewRoom({
  joined, choice, side, sideLabel = 'Evaluate', onLeave, title, leaveLabel = 'Leave the interview', status, help, lock, over = false, onJoined, offline = false, stacked = false,
}) {
  const { call, backup } = joined;
  const { frame, phase, me, people, count, locked, hangUp, remove } = useCallWindow(call.server, lock);
  const [address] = useState(() => callAddress(call, joined, choice));
  const [showSide, setShowSide] = useState(() => Boolean(side) && (stacked || window.innerWidth >= 900));
  const [helping, setHelping] = useState(false);

  // After our own Leave button, or the red one inside the call
  useEffect(() => {
    if (phase === 'over') onLeave();
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (me) onJoined?.(me);
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (over) hangUp();
  }, [over, hangUp]);

  const content = typeof side === 'function' ? side({ people, remove }) : side;
  return (
    <div className={`ivr${showSide && side ? ' has-side' : ''}${stacked ? ' is-stacked' : ''}`}>
      <header className="ivr-top">
        <strong>{title}</strong>
        {status || <TimeLeft slotAt={joined.slotAt} minutes={joined.minutes} />}
        {phase === 'in' && <span className="ivr-count" role="img" aria-label={`${count} people here`} title="People here"><Users aria-hidden="true" /> {count}</span>}
        {offline && <span className="ivr-offline" role="status"><WifiOff aria-hidden="true" /> Connecting again...</span>}
        <div className="ivr-top-buttons">
          {side && (
            <button type="button" className={`ivr-btn${showSide ? ' is-on' : ''}`} onClick={() => setShowSide(!showSide)} aria-expanded={showSide}>
              <ClipboardList aria-hidden="true" /> {sideLabel}
            </button>
          )}
          <button type="button" className="ivr-btn is-icon" onClick={() => setHelping(!helping)} aria-expanded={helping || phase === 'slow'} aria-label="The call does not work" title="The call does not work"><LifeBuoy aria-hidden="true" /></button>
          <button type="button" className="ivr-btn is-icon" onClick={phase === 'in' ? hangUp : onLeave} aria-label={leaveLabel} title={leaveLabel}><LogOut aria-hidden="true" /></button>
        </div>
      </header>

      <div className="ivr-body">
        <iframe
          ref={frame}
          src={address}
          title="Video call"
          allow="autoplay; camera; microphone; display-capture; fullscreen; speaker-selection; screen-wake-lock"
          referrerPolicy="no-referrer"
        />
        {((locked && phase !== 'in') || over) && (
          <div className="ivr-cover" role="status">{over ? 'Leaving the call...' : <><Loader2 className="animate-spin" aria-hidden="true" /> Opening the call...</>}</div>
        )}
        {(helping || phase === 'slow') && !over && (
          <div className="ivr-help" role="status">
            {help || <BackupHelp phase={phase} open={helping} backup={backup} />}
          </div>
        )}
      </div>

      {/* Kept while closed, so marks typed so far stay */}
      {side && <aside className="ivr-side" hidden={!showSide}><button type="button" className="ivr-side-close" onClick={() => setShowSide(false)} aria-label="Back to the video"><X aria-hidden="true" /></button>{content}</aside>}
    </div>
  );
}
