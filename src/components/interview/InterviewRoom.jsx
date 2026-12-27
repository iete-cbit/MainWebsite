import React, { useEffect, useState } from 'react';
import { ClipboardList, ExternalLink, LifeBuoy, LogOut, Users, X } from 'lucide-react';
import { useNow } from '../../utils/useEvents';
import { callAddress, useCallWindow } from './useCallWindow';

function TimeLeft({ slotAt, minutes }) {
  const now = useNow(5000);
  const start = new Date(slotAt).getTime();
  const left = Math.ceil((start + minutes * 60000 - now) / 60000);
  if (now < start) return <span>Starts at {new Date(start).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}</span>;
  return <span className={left <= 2 ? 'is-late' : ''}>{left > 0 ? `${left} min left` : 'Time is up'}</span>;
}

/** The live interview, or an online meeting. `side` is the score sheet, for team heads only. */
export default function InterviewRoom({ joined, choice, side, onLeave, title = `Interview: ${joined.candidate?.name}`, leaveLabel = 'Leave the interview' }) {
  const { call, backup } = joined;
  const { frame, phase, count, hangUp } = useCallWindow(call.server);
  const [address] = useState(() => callAddress(call, joined, choice));
  const [showSide, setShowSide] = useState(() => Boolean(side) && window.innerWidth >= 900);
  const [help, setHelp] = useState(false);

  // After our own Leave button, or the red one inside the call
  useEffect(() => {
    if (phase === 'over') onLeave();
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`ivr${showSide && side ? ' has-side' : ''}`}>
      <header className="ivr-top">
        <strong>{title}</strong>
        <TimeLeft slotAt={joined.slotAt} minutes={joined.minutes} />
        {phase === 'in' && <span className="ivr-count" role="img" aria-label={`${count} people here`} title="People here"><Users aria-hidden="true" /> {count}</span>}
        <div className="ivr-top-buttons">
          {side && (
            <button type="button" className={`ivr-btn${showSide ? ' is-on' : ''}`} onClick={() => setShowSide(!showSide)} aria-expanded={showSide}>
              <ClipboardList aria-hidden="true" /> Evaluate
            </button>
          )}
          <button type="button" className="ivr-btn is-icon" onClick={() => setHelp(!help)} aria-expanded={help || phase === 'slow'} aria-label="The call does not work" title="The call does not work"><LifeBuoy aria-hidden="true" /></button>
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
        {(help || phase === 'slow') && (
          <div className="ivr-help" role="status">
            <p><strong>{phase === 'slow' && !help ? 'Is the call not opening?' : 'Does the call not work?'}</strong> Reload this page first. If it fails for everyone, all of you can meet in the backup call.</p>
            <button type="button" className="ivr-btn is-main" onClick={() => window.location.reload()}>Reload</button>
            {backup && <a className="ivr-btn" href={backup} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" /> Backup call</a>}
          </div>
        )}
      </div>

      {/* Kept while closed, so marks typed so far stay */}
      {side && <aside className="ivr-side" hidden={!showSide}><button type="button" className="ivr-side-close" onClick={() => setShowSide(false)} aria-label="Back to the video"><X aria-hidden="true" /></button>{side}</aside>}
    </div>
  );
}
