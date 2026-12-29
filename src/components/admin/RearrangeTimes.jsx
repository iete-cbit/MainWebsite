import React, { useEffect, useRef, useState } from 'react';
import { CalendarClock, X } from 'lucide-react';
import { dayNumber, momentOn, planInterviews } from '../../utils/interviewPlan';
import { firstPreference } from '../../utils/recruitment';
import { Button, Field } from './AdminUI';
import { NotEarlier, problemWith } from './InterviewSchedule';
import { fmtDay, fmtSlot, fmtTime, fromIstInput } from './memberHelpers';
import { leaveOk, useUnsaved } from './unsaved';

const MINUTE = 60 * 1000;
const lasts = ({ at, minutes }) => ({ from: at, to: at + minutes * MINUTE });
const same = (a, b) => a?.at === b?.at && a?.minutes === b?.minutes;
const nameOf = (row) => row.customer?.name || row.candidateId;

/** The time someone has now. Without one, or when it is over, they need another. */
function slotNow(row, usual) {
  if (row.status !== 'scheduled' || !row.slotAt) return null;
  const slot = { at: new Date(row.slotAt).getTime(), minutes: row.minutes || usual };
  return lasts(slot).to > Date.now() ? slot : null;
}

/**
 * Other times for the interviews, for all of them or only for some. Every day is a list of its times: a
 * student goes to another time with two presses, or by dragging, and swaps with whoever has that time.
 * Those who are ticked move together to a new start. Nothing changes before it is saved.
 * rows: all candidates   inRoom: the interview that is going on   ticked: ids that are ticked at the start
 */
export default function RearrangeTimes({ rows, inRoom, ticked, settings, canEmail, busy, onSave, onClose }) {
  const [moves, setMoves] = useState(() => new Map()); // row id → { at, minutes }
  const [moving, setMoving] = useState(''); // the row that is on its way to another time
  const [over, setOver] = useState(0); // the time something is dragged over
  const [picked, setPicked] = useState(() => new Set(ticked));
  const [moreDays, setMoreDays] = useState([]);
  const [start, setStart] = useState({ date: '', time: settings.dayStart });
  const [email, setEmail] = useState(canEmail);
  const [notEarlier, setNotEarlier] = useState(false);
  const top = useRef(null);
  // In braces: newer browsers return a promise, which React would take for something to run at the end
  useEffect(() => { top.current.scrollIntoView(); }, []);

  const usual = settings.minutes;
  const people = rows.filter((r) => ['', 'scheduled', 'no_show'].includes(r.status || ''));
  const before = new Map(people.map((r) => [r.id, slotNow(r, usual)]));
  const isFixed = (row) => row.id === inRoom;
  // The list may have changed since: somebody else saved a time, or the interview was held
  const changes = new Map([...moves].filter(([id, slot]) => before.has(id) && id !== inRoom && !same(slot, before.get(id))));
  useUnsaved(changes.size > 0);
  const slotOf = (row) => changes.get(row.id) || before.get(row.id);

  const placed = people.filter(slotOf).map((row) => ({ ...slotOf(row), row }));
  const without = people.filter((row) => !slotOf(row));
  // The times people moved away from are free now, as long as nobody else is there
  const left = [...changes.keys()].map((id) => before.get(id)).filter((s) => s && !placed.some((p) => lasts(p).from < lasts(s).to && lasts(p).to > s.at));
  const days = [...new Set([...placed, ...left].map((s) => dayNumber(s.at)).concat(moreDays))].sort((a, b) => a - b).map((day) => {
    const free = planInterviews({
      count: 100, start: momentOn(day, settings.dayStart), minutes: usual, gap: settings.gap, until: settings.dayEnd, days: 1, busy: [...placed, ...left].map(lasts),
    }).filter((at) => at > Date.now()).map((at) => ({ at, minutes: usual }));
    return { day, slots: [...placed, ...left, ...free].filter((s) => dayNumber(s.at) === day).sort((a, b) => a.at - b.at) };
  });

  const active = people.find((r) => r.id === moving);
  const change = (list) => {
    const next = new Map(changes);
    for (const [row, slot] of list) next.set(row.id, slot);
    setMoves(next);
    setMoving('');
    setOver(0);
  };
  /** Whether the one who is moving can have this time. Someone without a time has none to give in return. */
  const canTake = (slot) => active && slot.row?.id !== active.id && (!slot.row || (Boolean(slotOf(active)) && !isFixed(slot.row)));
  const take = ({ at, minutes, row }) => change([[active, { at, minutes }], ...(row ? [[row, slotOf(active)]] : [])]);

  const able = people.filter((r) => !isFixed(r));
  const chosen = [...placed.map((p) => p.row).sort((a, b) => slotOf(a).at - slotOf(b).at), ...without].filter((r) => picked.has(r.id) && !isFixed(r));
  const tick = (list, on) => {
    const next = new Set(picked);
    list.forEach((r) => (on ? next.add(r.id) : next.delete(r.id)));
    setPicked(next);
  };
  const tickAll = (list, words) => (
    <label className="adm-check">
      <input type="checkbox" checked={list.length > 0 && list.every((r) => picked.has(r.id))} disabled={!list.length} onChange={(e) => tick(list, e.target.checked)} />
      {words}
    </label>
  );

  const from = start.date && start.time ? fromIstInput(`${start.date}T${start.time}`) : '';
  const plan = { start: from, minutes: usual, gap: settings.gap, until: settings.dayEnd, offDays: settings.offDays };
  const problem = start.date ? problemWith({ ...plan, time: start.time }) : '';
  const moveChosen = () => {
    const times = planInterviews({ ...plan, count: chosen.length, busy: placed.filter((p) => !chosen.includes(p.row)).map(lasts) });
    change(chosen.slice(0, times.length).map((row, i) => [row, { at: times[i], minutes: usual }]));
    setPicked(new Set(chosen.slice(times.length).map((r) => r.id)));
  };

  const line = (slot, key) => {
    const { row } = slot;
    const open = canTake(slot);
    const was = row && changes.has(row.id) && (before.get(row.id) ? `was ${fmtSlot(before.get(row.id).at)}` : 'had no time');
    const drag = row && !isFixed(row) && {
      draggable: true,
      onDragStart: (e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', nameOf(row));
        setMoving(row.id);
      },
      onDragEnd: () => {
        setMoving('');
        setOver(0);
      },
    };
    const drop = open && slot.at && {
      onDragOver: (e) => {
        e.preventDefault();
        if (over !== slot.at) setOver(slot.at);
      },
      onDrop: (e) => {
        e.preventDefault();
        take(slot);
      },
    };
    const mine = row && row.id === moving;
    const when = slot.at ? `${fmtDay(slot.at)}, ${fmtTime(slot.at)}` : '';
    return (
      <li
        key={key}
        className={[!row && 'is-free', mine && 'is-moving', was && 'is-changed', open && slot.at && over === slot.at && 'is-over'].filter(Boolean).join(' ')}
        {...drag}
        {...drop}
      >
        {row && !isFixed(row)
          ? <input type="checkbox" checked={picked.has(row.id)} onChange={(e) => tick([row], e.target.checked)} aria-label={`Select ${nameOf(row)}`} />
          : <span />}
        <b>{slot.at ? fmtTime(slot.at) : ''}</b>
        <div>
          {row ? <strong>{nameOf(row)}</strong> : 'Free'}
          {row && firstPreference(row) && <span className="adm-muted"> · {firstPreference(row)}</span>}
          {was && <small>{was}</small>}
          {row && isFixed(row) && <small>In the interview room now</small>}
          {row && !slot.at && <small>{row.status === 'no_show' ? `Did not join on ${fmtDay(row.slotAt)}` : row.slotAt ? `The time is over (${fmtSlot(row.slotAt)})` : 'No time yet'}</small>}
        </div>
        {mine
          ? <Button size="sm" onClick={() => setMoving('')}>Cancel</Button>
          : active
            ? open && slot.at && <Button size="sm" variant="primary" onClick={() => take(slot)} aria-label={row ? `Swap with ${nameOf(row)}, ${when}` : `Put ${nameOf(active)} here, ${when}`}>{row ? 'Swap' : 'Put here'}</Button>
            : row && !isFixed(row) && <Button size="sm" onClick={() => setMoving(row.id)} aria-label={`Move ${nameOf(row)}`}>Move</Button>}
      </li>
    );
  };

  return (
    <div ref={top} className="adm-card adm-rr">
      <div className="adm-card-head">
        <h3>Rearrange interview times</h3>
        <Button size="icon" icon={X} onClick={() => leaveOk() && onClose()} aria-label="Close" title="Close" />
      </div>
      <p className="adm-head-text">
        Press <strong>Move</strong> at a student, then choose the new time. If someone has that time, the two swap. On a computer you can also drag. To move many together, tick them and pick a new start. Nobody else&apos;s time changes.
      </p>

      <div className="adm-rr-many">
        {tickAll(able, `Select all ${able.length}`)}
        {chosen.length > 0 && (
          <div className="adm-rr-start">
            <span>New start for the {chosen.length} selected:</span>
            <input className="adm-input" type="date" aria-label="New day" value={start.date} onChange={(e) => setStart({ ...start, date: e.target.value })} />
            <input className="adm-input" type="time" aria-label="First one at" value={start.time} onChange={(e) => setStart({ ...start, time: e.target.value })} />
            <Button size="sm" variant="primary" disabled={!from || Boolean(problem)} onClick={moveChosen}>Move {chosen.length}</Button>
          </div>
        )}
      </div>
      {chosen.length > 0 && (problem
        ? <p className="adm-warn" role="alert">{problem}</p>
        : <p className="adm-muted">They follow one after the other in their present order, {usual} minutes each{settings.gap > 0 && ` and ${settings.gap} in between`}, around everyone who is not selected. What does not fit goes on the next day.</p>)}

      <div className="adm-rr-days">
        {without.length > 0 && (
          <section>
            <header>{tickAll(without, <strong>Need a time</strong>)}<span className="adm-muted">{without.length}</span></header>
            <ul>{without.map((row) => line({ row }, row.id))}</ul>
          </section>
        )}
        {days.map(({ day, slots }) => {
          const here = slots.filter((s) => s.row).map((s) => s.row);
          return (
            <section key={day}>
              <header>
                {tickAll(here.filter((r) => !isFixed(r)), <strong>{fmtDay(momentOn(day, '12:00'))}</strong>)}
                <span className="adm-muted">{here.length === 1 ? '1 interview' : `${here.length} interviews`}</span>
              </header>
              {slots.length ? <ul>{slots.map((s) => line(s, s.row?.id || s.at))}</ul> : <p className="adm-muted">No free time on this day any more.</p>}
            </section>
          );
        })}
        <section className="adm-rr-more">
          <Field
            label="Show another day"
            type="date"
            value=""
            onChange={(date) => {
              const day = date && dayNumber(fromIstInput(`${date}T12:00`));
              if (day >= dayNumber(Date.now())) setMoreDays([...moreDays, day]);
            }}
            note="With its free times, to move someone there."
          />
        </section>
      </div>

      <div className="adm-rr-bar" role="status">
        {active ? (
          <>
            <p><strong>{nameOf(active)}</strong> goes to another time. {slotOf(active) ? 'Press Swap or Put here at that time.' : 'Press Put here at a free time.'}</p>
            <Button onClick={() => setMoving('')}>Cancel</Button>
          </>
        ) : (
          <>
            <p>{changes.size ? <><strong>{changes.size === 1 ? '1 student gets' : `${changes.size} students get`} a new time.</strong> Not saved yet.</> : 'No changes yet.'}</p>
            {changes.size > 0 && canEmail && (
              <label className="adm-check"><input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} /> Email them the new time</label>
            )}
            {changes.size > 0 && <NotEarlier settings={settings} checked={notEarlier} onChange={setNotEarlier}>They cannot come earlier</NotEarlier>}
            <div className="adm-rr-buttons">
              <Button disabled={!changes.size || busy} onClick={() => setMoves(new Map())}>Undo all</Button>
              <Button
                variant="primary" icon={CalendarClock} disabled={!changes.size || busy}
                onClick={() => onSave([...changes].map(([id, { at, minutes }]) => ({ id: people.find((r) => r.id === id).candidateId, slotAt: new Date(at).toISOString(), minutes })), { email: email && canEmail, notEarlier })}
              >
                Save new times
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
