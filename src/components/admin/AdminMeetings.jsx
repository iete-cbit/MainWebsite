import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Ban, CalendarPlus, Check, ChevronDown, ChevronUp, Copy, Link2, Link2Off, Mail, MessageCircle, Pencil, RefreshCw, Send, Undo2 } from 'lucide-react';
import { api } from '../../utils/api';
import { useNow } from '../../utils/useEvents';
import {
  OPENS_BEFORE, STAGE_WORDS, endOf, guestPath, lengthInWords, meetingDay, meetingHours, meetingStage, meetingTime, opensAt, startOf,
} from '../../utils/meetings';
import { useDelete } from './DeleteRecords';
import { Badge, Button, EditorForm, Field, OpenHead, PageHeader, PickList, PickRow, Tabs, Task } from './AdminUI';
import { Arranged } from './ListTools';
import { meetingFields } from './listFields';
import { useAddress } from './QrCodes';
import { fmtDay, fromIstInput, toIstInput, todayIst } from './memberHelpers';

/** Admin → Meetings: online meetings of the Core Committee, with the reminder emails. */

const post = (action, body) => api(`/api/admin?action=${action}`, { method: 'POST', body });
const one = (n, word, more = `${word}s`) => `${n} ${n === 1 ? word : more}`;

const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240];
const TONES = { scheduled: 'info', open: 'wait', live: 'ok', cancelled: 'bad' };
const MAIL_STATES = {
  delivered: ['Delivered', 'ok'],
  sent: ['Sent', 'info'],
  failed: ['Failed', 'bad'],
  'no-email': ['No email', 'wait'],
  '': ['Not sent yet', undefined],
};

const isPast = (m, now) => now > (m.status === 'cancelled' ? startOf(m) : endOf(m));
const count = (m, ...states) => m.mail.people.filter((p) => states.includes(p.state)).length;

/* ---------------------------------------------------------------- add or change a meeting */

function MeetingForm({ meeting, groups, onSave, onClose }) {
  const [day, time] = toIstInput(meeting?.startsAt).split('T');
  const [form, setForm] = useState({
    group: meeting?.group || groups[0].id,
    title: meeting?.title || '',
    day: day || '',
    time: time || '',
    minutes: meeting?.minutes || 60,
    about: meeting?.about || '',
  });
  const [saving, setSaving] = useState(false);
  const set = (key) => ({ value: form[key], onChange: (v) => setForm((f) => ({ ...f, [key]: v })) });
  const lengths = [...new Set([...LENGTHS, Number(meeting?.minutes) || 60])].sort((a, b) => a - b);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    await onSave({ id: meeting?.id, group: form.group, title: form.title, startsAt: fromIstInput(`${form.day}T${form.time}`), minutes: Number(form.minutes), about: form.about });
    setSaving(false);
  };

  return (
    <EditorForm
      title={meeting ? 'Change meeting' : 'Schedule a meeting'}
      note="The video call is made for you. Members open it with the Join Meeting button on their dashboard, so there is no link to send around. For someone else, make a link afterwards: press Open, then Link for guests."
      saveLabel={saving ? 'Saving...' : meeting ? 'Save changes' : 'Schedule meeting'}
      onCancel={onClose}
      onSubmit={(e) => (saving ? e.preventDefault() : submit(e))}
    >
      {groups.length > 1 && !meeting && <Field label="For" wide options={groups.map((g) => [g.id, g.name])} {...set('group')} />}
      <Field label="Meeting title" wide required maxLength={100} placeholder="Weekly planning meeting" {...set('title')} />
      <div className="adm-wide adm-fields adm-fields--3">
        <Field label="Date" type="date" required min={meeting ? undefined : todayIst()} {...set('day')} />
        <Field label="Start time (India time)" type="time" required {...set('time')} />
        <Field label="Length" options={lengths.map((m) => [m, lengthInWords(m)])} {...set('minutes')} />
      </div>
      <Field label="Description (optional)" wide rows={4} maxLength={1000} placeholder="What will be discussed, what to prepare" {...set('about')} />
    </EditorForm>
  );
}

/* ---------------------------------------------------------------- one meeting */

/** What the big button does now: { label, main (it is time), ask (question first), done } */
function reminderButton(m, now) {
  const { people, sentAt, oldTime } = m.mail;
  const reachable = people.filter((p) => p.state !== 'no-email').length;
  const due = count(m, 'failed', '');
  if (m.status === 'cancelled') {
    if (reachable && !due) return { label: 'Cancellation sent', done: true };
    return { label: sentAt ? `Send to ${due} more` : 'Send cancellation', main: true };
  }
  if (reachable && !due) return { label: 'Reminder sent', done: true };
  if (oldTime && !sentAt) return { label: 'Send new time', main: true };
  if (sentAt) return { label: count(m, 'failed') === due ? `Try ${due} again` : `Send to ${due} more`, main: true };
  const early = now < opensAt(m);
  return {
    label: 'Send reminder',
    main: !early,
    ask: early && `The reminder is meant for about ${OPENS_BEFORE} minutes before the meeting, so from ${meetingTime(opensAt(m))} on ${meetingDay(opensAt(m))}. Everyone gets it only once. Send it now?`,
  };
}

/** One line about the emails of a meeting. */
function MailLine({ meeting: m, now }) {
  const { sentAt, oldTime } = m.mail;
  const cancelled = m.status === 'cancelled';
  const out = count(m, 'sent', 'delivered');
  const failed = count(m, 'failed');
  if (!sentAt && !failed) {
    if (isPast(m, now)) return <p className="adm-muted">No email was sent.</p>;
    if (oldTime) return <p className="adm-warn"><strong>The time changed after the reminder.</strong> Send the new time to everyone.</p>;
    if (cancelled) return <p className="adm-warn">Members see this on their dashboard. They were not emailed yet.</p>;
    return now < opensAt(m)
      ? <p className="adm-muted">Send the reminder from {meetingTime(opensAt(m))} on {fmtDay(opensAt(m))}</p>
      : <p className="adm-warn"><strong>It is time to send the reminder.</strong></p>;
  }
  return (
    <p>
      {out > 0 && <span className="adm-ok">{cancelled ? 'Cancellation' : 'Reminder'} sent to {one(out, 'member')} at {meetingTime(sentAt)}{count(m, 'delivered') > 0 && `, ${count(m, 'delivered')} delivered`}. </span>}
      {failed > 0 && <strong className="adm-bad">{failed} failed. </strong>}
      {count(m, '') > 0 && <span className="adm-warn">{count(m, '')} not sent yet.</span>}
    </p>
  );
}

function Delivery({ meeting: m, now, canEmail, busy, onCheck, onAgain, setPlace }) {
  const { people, sentAt } = m.mail;
  const all = sentAt && !count(m, 'failed', '');
  return (
    <div className="adm-mt-mails">
      <ul className="adm-pnl-list">
        {people.map((p) => {
          const [word, tone] = MAIL_STATES[p.state];
          return (
            <li key={p.id}>
              <div>
                <strong>{p.name}</strong>
                <span className="adm-muted">{[p.title, p.at && meetingTime(p.at), p.note].filter(Boolean).join(' · ')}</span>
              </div>
              {p.state === 'no-email'
                ? <Button size="sm" icon={Pencil} onClick={() => setPlace({ tab: 'directory', item: p.id })} aria-label={`Add an email for ${p.name}`}>Add email</Button>
                : <Badge tone={tone}>{word}</Badge>}
            </li>
          );
        })}
        {!people.length && <li className="adm-muted">{isPast(m, now) ? 'No email was sent.' : 'Nobody is in this group yet. Add members under People.'}</li>}
      </ul>
      {sentAt && (
        <>
          <p className="adm-muted">&ldquo;Sent&rdquo; means the email is on its way. &ldquo;Delivered&rdquo; means it reached the mailbox, which can take a few minutes to show here.</p>
          <div className="adm-mt-buttons">
            <Button size="sm" icon={RefreshCw} spin={busy === 'check'} disabled={Boolean(busy)} onClick={onCheck}>Check again</Button>
            {all && canEmail && !isPast(m, now) && <Button size="sm" icon={Send} disabled={Boolean(busy)} onClick={onAgain}>Send once more</Button>}
          </div>
        </>
      )}
    </div>
  );
}

/** The link for people outside the group, with the ways to send it. */
function GuestLink({ meeting: m, busy, showToast, onStop }) {
  const address = useAddress(guestPath(m));
  const words = `You are invited to an online meeting of CBIT IETE.\n\n${m.title}\n${meetingDay(startOf(m))}, ${meetingHours(m)} (India time)\n\nOpen this link, type your name and press Join Meeting:\n${address}\n\nIt opens ${OPENS_BEFORE} minutes before the start. Please allow the camera and microphone.`;
  const copy = async (text, done) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(done);
    } catch {
      window.prompt('Copy this:', text);
    }
  };
  return (
    <div className="adm-mt-mails">
      <p><strong>Link for guests.</strong> Anyone with this link can join this one meeting after typing their name, without an account. They see its title and time, but not the description or your other meetings.</p>
      {/^https?:\/\/(localhost|127\.)/.test(address) && <p className="adm-warn">This is the test website on your computer. Share the link from the live website, or others cannot open it.</p>}
      <input className="adm-input" readOnly value={address} aria-label={`Guest link for ${m.title}`} onFocus={(e) => e.target.select()} />
      <div className="adm-mt-share">
        <Button size="sm" variant="primary" icon={Copy} onClick={() => copy(address, 'Link copied. Send it only to the people you want in this meeting.')}>Copy link</Button>
        <Button size="sm" icon={Copy} onClick={() => copy(words, 'Invitation copied, with the date, time and link.')}>Copy invitation</Button>
        <a className="adm-btn adm-btn--secondary adm-btn--sm" href={`https://wa.me/?text=${encodeURIComponent(words)}`} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" /> WhatsApp</a>
        <Button size="sm" variant="danger" icon={Link2Off} disabled={Boolean(busy)} onClick={onStop}>Turn off link</Button>
      </div>
      <p className="adm-muted">In the call, their name ends with &ldquo;(Guest)&rdquo;. They go in once a member has joined. Guests get no emails from here, so tell them yourself if the time changes.</p>
    </div>
  );
}

/** One meeting: when it is, how far its emails are, the button for the next email, and the rest behind "Open". */
function MeetingRow({ meeting: m, now, canEmail, busy, setPlace, showToast, onRemind, onCheck, onShare, onEdit, onCancel, onDelete }) {
  const [open, setOpen] = useState(false);
  const [part, setPart] = useState('emails');
  const stage = meetingStage(m, now);
  const past = isPast(m, now);
  const cancelled = stage === 'cancelled';
  const button = reminderButton(m, now);
  const nobody = !m.mail.people.some((p) => p.state !== 'no-email');
  const canShare = !past && !cancelled;
  const shown = canShare ? part : 'emails';

  const remind = (again) => {
    const question = again ? `Everyone has got this email already. Send “${m.title}” to all of them once more?` : button.ask;
    if (!question || window.confirm(question)) onRemind(m, again ? m.mail.sentAt : '');
  };
  const stop = () =>
    window.confirm('Turn off this link? Nobody can join with it any more. Guests who are in the call right now stay in it. You can share a new link later.') && onShare(m, false);
  const toggle = () => {
    setOpen(!open);
    if (!open && m.mail.sentAt) onCheck(m);
  };

  return (
    <PickRow
      name={m.title}
      title={(
        <>
          <div className="adm-cell-line"><strong>{m.title}</strong></div>
          <div>{fmtDay(startOf(m))}, {meetingHours(m)} ({lengthInWords(m.minutes)})</div>
        </>
      )}
      info={(
        <>
          <MailLine meeting={m} now={now} />
          {canShare && m.guestKey && <p className="adm-muted">The link for guests is on.</p>}
        </>
      )}
      status={<Badge tone={TONES[stage]}>{STAGE_WORDS[stage]}</Badge>}
      action={!past && (
        <Button
          size="sm"
          variant={button.main && !nobody && canEmail ? 'primary' : 'secondary'}
          icon={button.done ? Check : Send}
          disabled={Boolean(busy) || button.done || !canEmail || nobody}
          title={canEmail ? undefined : 'Emails are not set up on this server yet'}
          onClick={() => remind(false)}
          aria-label={`${button.label}: ${m.title}`}
        >
          {busy === 'send' ? 'Sending...' : button.label}
        </Button>
      )}
      open={open}
      onOpen={toggle}
    >
      <div className="adm-panel adm-person">
        <OpenHead name={m.title} busy={Boolean(busy)} onDelete={() => onDelete(m)}>
          {!past && (
            <>
              <Button size="sm" icon={Pencil} disabled={Boolean(busy)} onClick={() => onEdit(m)} aria-label={`Edit ${m.title}`}>Edit</Button>
              <Button size="sm" icon={cancelled ? Undo2 : Ban} disabled={Boolean(busy)} onClick={() => onCancel(m, !cancelled)} aria-label={`${cancelled ? 'Bring back' : 'Cancel'} ${m.title}`}>
                {cancelled ? 'Bring back' : 'Cancel meeting'}
              </Button>
            </>
          )}
        </OpenHead>
        {m.about && <p className="adm-letter">{m.about}</p>}
        <Tabs
          label={`About ${m.title}`}
          value={shown}
          onChange={setPart}
          items={[{ id: 'emails', label: 'Email status of each member' }, ...(canShare ? [{ id: 'guests', label: 'Link for guests' }] : [])]}
        />
        {shown === 'emails'
          ? <Delivery meeting={m} now={now} canEmail={canEmail} busy={busy} onCheck={() => onCheck(m)} onAgain={() => remind(true)} setPlace={setPlace} />
          : m.guestKey
            ? <GuestLink meeting={m} busy={busy} showToast={showToast} onStop={stop} />
            : (
              <div className="adm-person-told">
                <p>For someone outside the Core Committee. Anyone with the link can join this one meeting, without an account.</p>
                <Button size="sm" icon={Link2} disabled={Boolean(busy)} onClick={() => onShare(m, true)}>Make a link</Button>
              </div>
            )}
      </div>
    </PickRow>
  );
}

/** Members who cannot be reached: one line, and the list only when the admin asks for it. */
function NoEmail({ people, setPlace }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="adm-card">
      <Task
        title={people.length === 1 ? `${people[0].name} has no email` : `${people.length} members have no email`}
        text="They get no reminder and cannot sign in to join."
      >
        {people.length === 1
          ? <Button icon={Pencil} onClick={() => setPlace({ tab: 'directory', item: people[0].id })} aria-label={`Add an email for ${people[0].name}`}>Add email</Button>
          : <Button icon={open ? ChevronUp : ChevronDown} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide them' : 'Show them'}</Button>}
      </Task>
      {open && people.length > 1 && (
        <ul className="adm-pnl-list">
          {people.map((p) => (
            <li key={p.id}>
              <div><strong>{p.name}</strong></div>
              <Button size="sm" icon={Pencil} onClick={() => setPlace({ tab: 'directory', item: p.id })} aria-label={`Add an email for ${p.name}`}>Add email</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- the screen */

export function MeetingsAdmin({ setPlace, showToast }) {
  const [board, setBoard] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState({}); // meeting id → 'send' | 'check' | 'save'
  const [editing, setEditing] = useState(null); // null, {} for a new one, or the meeting
  const [show, setShow] = useState('ahead');
  const now = useNow(10000);

  // An answer that was asked for earlier must not replace a newer one
  const latest = useRef(0);
  const ask = useCallback(async (request) => {
    const mine = ++latest.current;
    const answer = await request();
    if (mine === latest.current) setBoard(answer);
    return answer;
  }, []);
  const load = useCallback(async () => {
    try {
      await ask(() => api('/api/admin?action=meetings'));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [ask]);

  useEffect(() => {
    load();
    // Another admin may have sent or changed something
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 60000);
    return () => clearInterval(timer);
  }, [load]);

  const refresh = async () => {
    setLoading(true);
    await load();
    setLoading(false);
  };
  const work = async (id, what, run) => {
    setBusy((b) => ({ ...b, [id]: what }));
    try {
      return await run();
    } catch (err) {
      showToast(err.message, 'error');
      await load();
      return null;
    } finally {
      setBusy(({ [id]: _, ...rest }) => rest);
    }
  };

  const check = (m) => work(m.id, 'check', () => ask(() => post('meeting-delivery', { id: m.id })));
  const checks = useRef([]);
  useEffect(() => () => checks.current.forEach(clearTimeout), []);

  const remind = (m, again) =>
    work(m.id, 'send', async () => {
      const { sent, failed } = await ask(() => post('meeting-remind', { id: m.id, again }));
      if (failed.length) showToast(`${sent ? `Sent to ${one(sent, 'member')}. ` : ''}Not sent to: ${failed.join(', ')}.`, 'error');
      else showToast(`Email sent to ${one(sent, 'member')}.`);
      // By then most of them have arrived
      if (sent) checks.current.push(...[8000, 40000].map((ms) => setTimeout(() => ask(() => post('meeting-delivery', { id: m.id })).catch(() => {}), ms)));
    });
  const save = async (values) => {
    const told = editing.mail?.sentAt && editing.status !== 'cancelled' && editing.startsAt !== values.startsAt;
    try {
      await ask(() => post('meeting-save', values));
      setEditing(null);
      setShow('ahead');
      showToast(told ? 'Meeting changed. Press “Send new time” to tell everyone.' : values.id ? 'Meeting changed. Members see it on their dashboard.' : 'Meeting scheduled. Members see it on their dashboard.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
  const cancel = (m, cancelled) => {
    if (cancelled && !window.confirm(`Cancel “${m.title}”? Members see it as cancelled and cannot join any more.`)) return;
    work(m.id, 'save', async () => {
      await ask(() => post('meeting-cancel', { id: m.id, cancelled }));
      showToast(cancelled ? 'Meeting cancelled. Press “Send cancellation” to email everyone.' : 'The meeting takes place again.');
    });
  };

  const share = (m, on) =>
    work(m.id, 'save', async () => {
      await ask(() => post('meeting-share', { id: m.id, on }));
      if (!on) showToast('The link is turned off.');
      return true;
    });

  const del = useDelete({
    remove: (ids) => post('delete', { kind: 'meeting', ids }),
    note: 'It disappears from the members’ dashboard, with its email status. Members are not told. To tell them, cancel the meeting and send the cancellation first.',
    tip: '',
    showToast,
    onDone: load,
  });

  const ahead = board?.meetings.filter((m) => !isPast(m, now)) || [];
  const past = (board?.meetings.filter((m) => isPast(m, now)) || []).reverse();
  const shown = show === 'ahead' ? ahead : past;
  const noEmail = board?.groups.flatMap((g) => g.people.filter((p) => p.noEmail)) || [];

  return (
    <>
      <PageHeader
        title="Meetings"
        text={`Online meetings for ${board ? board.groups.map((g) => `the ${one(g.people.length, `${g.name} member`)}`).join(' and ') : 'the Core Committee'} under People. Send the reminder about ${OPENS_BEFORE} minutes before. They sign in and press Join Meeting.`}
      >
        <Button icon={RefreshCw} spin={loading} onClick={refresh}>Refresh</Button>
        <Button variant="primary" icon={CalendarPlus} disabled={!board} onClick={() => setEditing({})}>Schedule meeting</Button>
      </PageHeader>
      {editing && <MeetingForm key={editing.id || 'new'} meeting={editing.id ? editing : null} groups={board.groups} onSave={save} onClose={() => setEditing(null)} />}
      {error && <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
      {board && !board.canEmail && (
        <p className="adm-problem is-warning"><Mail aria-hidden="true" /> Emails are not set up on this server, so reminders cannot be sent. Members still see their meetings when they sign in.</p>
      )}
      {noEmail.length > 0 && <NoEmail people={noEmail} setPlace={setPlace} />}
      <Tabs
        label="Show meetings"
        value={show}
        onChange={setShow}
        items={[{ id: 'ahead', label: 'Upcoming', count: board ? ahead.length : undefined }, { id: 'past', label: 'Past', count: board ? past.length : undefined }]}
      />
      {!shown.length ? (
        <div className="adm-list adm-empty">{!board ? (error ? 'Not loaded.' : 'Loading...') : show === 'past' ? 'No past meetings yet.' : 'No meeting is planned. Press “Schedule meeting” to add one.'}</div>
      ) : (
        <Arranged key={show} rows={shown} fields={meetingFields(now)} placeholder="Search meetings" usual={show === 'ahead' ? 'Next one first' : 'Latest first'}>
          {(rows) => (
            <PickList badges hasAction={show === 'ahead'} className="is-meetings">
              {rows.map((m) => (
                <MeetingRow
                  key={m.id}
                  meeting={m}
                  now={now}
                  canEmail={board.canEmail}
                  busy={busy[m.id]}
                  setPlace={setPlace}
                  showToast={showToast}
                  onRemind={remind}
                  onShare={share}
                  onCheck={check}
                  onEdit={setEditing}
                  onCancel={cancel}
                  onDelete={(x) => del.ask([{ id: x.id, name: x.title }])}
                />
              ))}
            </PickList>
          )}
        </Arranged>
      )}
      {del.dialog}
    </>
  );
}
