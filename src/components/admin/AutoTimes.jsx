import React from 'react';
import { CheckCircle2, CirclePause, CirclePlay, XCircle } from 'lucide-react';
import { dayNumber } from '../../utils/interviewPlan';
import { Badge, Button, Task } from './AdminUI';
import { fmtSlot, fmtTime } from './memberHelpers';

/** '3 students at 8:12 PM, 1 of them to another day', or '' while no time changed by itself. */
export function lastChange(moved) {
  if (!moved) return '';
  const when = dayNumber(moved.at) === dayNumber(Date.now()) ? `at ${fmtTime(moved.at)}` : `on ${fmtSlot(moved.at)}`;
  const days = moved.days === 0 ? '' : `, ${moved.days === moved.count ? '' : `${moved.days} of them `}to another day`;
  return `${moved.count === 1 ? '1 student' : `${moved.count} students`} ${when}${days}`;
}

/** Step 2: interview times that follow the interviews by themselves (api/_lib/interviewFlow.js), on or off. */
export default function AutoTimes({ settings, times, canEmail, busy, runIv }) {
  const on = settings.autoTimes;
  return (
    <Task
      title="Automatic times"
      badge={on ? <Badge tone="ok" icon={CheckCircle2}>On</Badge> : <Badge icon={XCircle}>Off</Badge>}
      text={on ? (
        <>
          When an interview ends early or late, the next ones move with it. Whoever is not interviewed today comes first on the next day, and if time is left today, the next day&apos;s students come today.
          {times?.moved && <> <span className="adm-muted">Last change: {lastChange(times.moved)}.</span></>}
        </>
      ) : 'Times only change when you change them.'}
      warnings={on ? [
        times?.paused && 'Paused: no interview was held on the last two interview days. It goes on when the panel opens the interview room, or when you set new times.',
        !canEmail && 'Emails are not set up on this server, so nobody is moved to an earlier time.',
      ] : []}
    >
      <Button icon={on ? CirclePause : CirclePlay} disabled={busy} onClick={() => runIv('auto', 'settings', { settings: { autoTimes: !on } }, on ? 'Times stay as they are now.' : 'Times follow the interviews now.')}>
        {on ? 'Turn off' : 'Turn on'}
      </Button>
    </Task>
  );
}
