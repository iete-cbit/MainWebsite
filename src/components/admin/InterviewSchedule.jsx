import React, { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { busyTimes, isAhead, minutesOf, planInterviews, timeOfDay } from '../../utils/interviewPlan';
import { Button, Field, FormActions } from './AdminUI';
import { fmtDay, fmtSlot, fmtTime, fromIstInput, toIstInput } from './memberHelpers';

/** Interview times in Admin → EB recruitment: for everyone at once, or for one candidate. */

const WEEK = [['Mon', 1], ['Tue', 2], ['Wed', 3], ['Thu', 4], ['Fri', 5], ['Sat', 6], ['Sun', 0]];
const DAY_MS = 24 * 60 * 60 * 1000;

/** Today while the start time is still ahead, else tomorrow. */
const firstDay = (time) => toIstInput(Date.now() + (timeOfDay(Date.now()) < time ? 0 : DAY_MS)).slice(0, 10);

/** What is wrong with a plan for many interviews, or ''. */
export function problemWith({ start, minutes, gap, time, until, offDays }) {
  if (!start) return 'Pick the first day and the time of the first interview.';
  if (!(minutes >= 5 && minutes <= 120)) return 'An interview can take 5 to 120 minutes.';
  if (!(gap >= 0 && gap <= 60)) return 'There can be 0 to 60 minutes in between.';
  if (!(minutesOf(time) + minutes <= minutesOf(until))) return 'Not even one interview fits before the end of the day. Pick a later end.';
  if (offDays.length === 7) return 'Tick at least one day of the week.';
  if (new Date(start) < Date.now() - 5 * 60 * 1000) return 'The start time is already over. Pick a later one.';
  return '';
}

/**
 * Gives everyone who waits a time, one interview after the other: the admin only picks when the first
 * one starts. What does not fit in a day goes on at the same time on the next one.
 * chosen: the candidates to schedule, in order   scheduled: those who have a time already
 */
export function AutoSchedule({ settings, chosen, ticked, scheduled, canEmail, busy, onSchedule }) {
  const [form, setForm] = useState(() => ({
    date: firstDay(settings.dayStart), time: settings.dayStart, minutes: settings.minutes, gap: settings.gap,
    until: settings.dayEnd, offDays: settings.offDays, email: canEmail,
  }));
  const [listOpen, setListOpen] = useState(false);
  const [more, setMore] = useState(false);
  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });

  const plan = {
    start: form.date && form.time ? fromIstInput(`${form.date}T${form.time}`) : '',
    minutes: Number(form.minutes), gap: Number(form.gap), until: form.until, offDays: form.offDays,
  };
  const problem = problemWith({ ...plan, time: form.time });
  const times = problem ? [] : planInterviews({ ...plan, count: chosen.length, busy: busyTimes(scheduled, settings.minutes) });
  const days = new Map();
  times.forEach((at, i) => {
    const day = fmtDay(at);
    days.set(day, [...(days.get(day) || []), { at, row: chosen[i] }]);
  });
  const most = Math.max(0, ...[...days.values()].map((list) => list.length));
  const n = chosen.length;
  const tooMany = !problem && times.length < n;
  const cramped = minutesOf(plan.until) < minutesOf(form.time || '00:00') + plan.minutes;
  const free = WEEK.filter(([, day]) => !form.offDays.includes(day)).map(([name]) => name);
  const after = (at, earlier) => (fmtDay(at) === fmtDay(earlier) ? fmtTime(at) : fmtSlot(at));

  return (
    <form
      className="adm-card"
      onSubmit={(e) => {
        e.preventDefault();
        onSchedule({ ids: chosen.map((r) => r.candidateId), ...plan }, form.email);
      }}
    >
      <div className="adm-card-head">
        <h3>{ticked ? `Give ${n === 1 ? 'the 1 ticked student' : `the ${n} ticked students`} a time` : n === 1 ? 'Give 1 student a time' : `Give all ${n} students a time`}</h3>
      </div>
      <p className="adm-head-text">Pick when the first interview starts. The others follow by themselves, in the order they sent the form.</p>
      <div className="adm-sched-first">
        <Field label="First day" type="date" required {...set('date')} />
        <Field label="First interview at" type="time" required {...set('time')} />
        <p>
          <strong>{plan.minutes} minutes each</strong>, {plan.gap} in between, until {form.until ? fmtTime(fromIstInput(`2026-01-01T${form.until}`)) : '?'}, {free.length === 7 ? 'every day' : free.join(', ') || 'no day'}.{' '}
          <button type="button" className="adm-link" aria-expanded={more || cramped} onClick={() => setMore(!more)}>{more ? 'Done' : 'Change'}</button>
        </p>
      </div>
      {(more || cramped) && (
        <div className="adm-panel">
          <div className="adm-fields adm-fields--3">
            <Field label="Minutes per interview" type="number" min="5" max="120" required {...set('minutes')} />
            <Field label="Minutes in between" type="number" min="0" max="60" required title="For the panel to decide the marks and the position" {...set('gap')} />
            <Field label="Finish by" type="time" required {...set('until')} />
          </div>
          <fieldset className="adm-sched-days">
            <legend className="adm-label">Interview days</legend>
            {WEEK.map(([name, day]) => (
              <label key={day} className="adm-check">
                <input
                  type="checkbox"
                  checked={!form.offDays.includes(day)}
                  onChange={(e) => setForm({ ...form, offDays: e.target.checked ? form.offDays.filter((d) => d !== day) : [...form.offDays, day] })}
                />
                {name}
              </label>
            ))}
          </fieldset>
        </div>
      )}
      <div className="adm-sched-more">
        <label className="adm-check">
          <input type="checkbox" checked={form.email} disabled={!canEmail} onChange={(e) => setForm({ ...form, email: e.target.checked })} />
          {canEmail ? 'Email each student their time' : 'Emails are not set up on this server. Students see their time on their dashboard.'}
        </label>
      </div>
      <div className="adm-sched-plan">
        {problem || tooMany ? (
          <p className="adm-warn" role="alert">{problem || `Only ${times.length} of ${n} fit within a year. Pick shorter interviews or a later end of the day.`}</p>
        ) : n > 0 && (
          <p>
            <strong>{n === 1 ? '1 interview' : `${n} interviews`}{days.size > 1 && `, ${days.size} days, up to ${most} a day`}.</strong>{' '}
            First {fmtSlot(times[0])}{n > 1 && <>, next {after(times[1], times[0])}</>}{n > 2 && <>, last {fmtSlot(times[n - 1])}</>}.{' '}
            <button type="button" className="adm-link" aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}>{listOpen ? 'Hide the list' : 'See every time'}</button>
          </p>
        )}
        <Button type="submit" variant="primary" icon={CalendarClock} disabled={!n || Boolean(problem) || tooMany || busy}>
          {ticked ? `Schedule ${n} ticked` : `Schedule all ${n}`}
        </Button>
      </div>
      {listOpen && times.length > 0 && (
        <div className="adm-sched-list">
          {[...days].map(([day, list]) => (
            <section key={day}>
              <h4>{day}</h4>
              <ol>{list.map(({ at, row }) => <li key={row.id}><b>{fmtTime(at)}</b> {row.customer?.name || row.candidateId}</li>)}</ol>
            </section>
          ))}
        </div>
      )}
    </form>
  );
}

/** The time of one interview. `others` are all interviews, to warn about two at the same time. */
export function SlotEditor({ row, others, settings, canEmail, runIv, busy, emailTimes, onDone }) {
  const [when, setWhen] = useState(row.slotAt ? toIstInput(row.slotAt) : '');
  const [minutes, setMinutes] = useState(row.minutes || settings.minutes);
  const [email, setEmail] = useState(canEmail);
  const id = row.candidateId;

  const from = when ? new Date(fromIstInput(when)).getTime() : NaN;
  const clash = others.find((r) => r.id !== row.id && busyTimes([r], settings.minutes).some((b) => from < b.to && from + minutes * 60000 > b.from));

  const save = async (e) => {
    e.preventDefault();
    const out = await runIv(row.id, 'schedule', { id, slotAt: fromIstInput(when), minutes }, 'Interview time saved.');
    if (!out) return;
    onDone();
    // Not when nothing changed and they were told already, or when the time is over
    const saved = out.candidates.find((r) => r.id === row.id);
    if (email && saved && !saved.notifiedAt && isAhead(saved, settings.minutes)) await emailTimes([id]);
  };

  return (
    <form onSubmit={save} className="adm-iv-sheet">
      <div className="adm-fields">
        <Field label="Date and time (India time)" type="datetime-local" required value={when} onChange={setWhen} />
        <Field label="Minutes" type="number" min="5" max="120" value={minutes} onChange={setMinutes} />
      </div>
      {clash && <p className="adm-warn">This is at the same time as the interview of {clash.customer?.name || 'someone else'} ({fmtSlot(clash.slotAt)}).</p>}
      {canEmail && (
        <label className="adm-check">
          <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} />
          Email the student this time
        </label>
      )}
      <FormActions onCancel={onDone}>
        {row.slotAt && (
          <Button
            variant="danger"
            disabled={busy}
            onClick={async () => {
              if (await runIv(row.id, 'schedule', { id, slotAt: '' }, 'Time removed.')) onDone();
            }}
          >
            Remove time
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={busy}>Save time</Button>
      </FormActions>
    </form>
  );
}
