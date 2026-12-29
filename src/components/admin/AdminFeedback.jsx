import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, EyeOff, Lock, LockOpen, Mail, MessageSquareText, RefreshCw, Send, Star, X } from 'lucide-react';
import { api } from '../../utils/api';
import { downloadTextFile } from '../../utils/cmsExport';
import { DEFAULT_QUESTIONS, OPEN_DAYS, RATING_WORDS, STARS, feedbackAddress, tally } from '../../utils/feedback';
import CustomFieldsEditor from './CustomFieldsEditor';
import { DeleteTicked, useDelete } from './DeleteRecords';
import { QrButton } from './QrCodes';
import { BackLink, Badge, Button, EditorForm, Field, OpenHead, PageHeader, PickBar, PickList, PickRow, Tabs, Task } from './AdminUI';
import { Arranged, ListTools, NothingFound, useArrange } from './ListTools';
import { feedbackEventFields, feedbackFields } from './listFields';
import { StatusSelect } from './Status';
import { fmtShortDate, toCsv } from './memberHelpers';
import { leaveOk } from './unsaved';

const post = (action, body) => api(`/api/admin?action=${action}`, { method: 'POST', body });

const one = (n, word, more = `${word}s`) => `${n} ${n === 1 ? word : more}`;
const outOfFive = (n) => (Math.round(n * 10) / 10).toFixed(1);

function StateBadge({ event }) {
  if (event.gone) return <Badge>Deleted event</Badge>;
  if (event.state === 'open') return <Badge tone="ok">Open</Badge>;
  if (event.state === 'closed') return <Badge>Closed</Badge>;
  return <Badge tone="info">{event.endsAt ? 'Opens after the event' : 'Not open yet'}</Badge>;
}

/** What the admin can choose by hand. Before the event it can also just wait. */
const stateChoices = (event) => [
  ...(event.state === 'before' ? [['before', event.endsAt ? 'Opens by itself' : 'Not open yet', 'info']] : []),
  ['open', 'Open', 'ok'],
  ['closed', 'Closed', undefined],
];

/* ---------------------------------------------------------------- the questions */

function QuestionsEditor({ questions, onChange }) {
  return (
    <CustomFieldsEditor
      questions
      ratings
      empty="People then only give stars for the whole event."
      fields={questions}
      onChange={onChange}
    />
  );
}

function UsualQuestions({ questions, onSave, onClose }) {
  const [list, setList] = useState(questions);
  return (
    <EditorForm
      title="Questions after every event"
      note="First, everyone gives 1 to 5 stars for the event as a whole. These questions come after it. Feedback that was already sent keeps its answers."
      saveLabel="Save questions"
      onCancel={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        onSave(list);
      }}
    >
      <QuestionsEditor questions={list} onChange={setList} />
      <div className="adm-wide">
        <Button size="sm" data-changes onClick={() => setList(DEFAULT_QUESTIONS)}>Back to the first questions</Button>
      </div>
    </EditorForm>
  );
}

/* ---------------------------------------------------------------- all events */

const RANK = { open: 0, before: 2, closed: 3 };
/** Open ones first, then those with answers, then what comes next. */
const inOrder = (a, b) => {
  const rank = (e) => (e.state !== 'open' && e.answered ? 1 : RANK[e.state]);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  return rank(a) === 2 ? (a.endsAt || Infinity) - (b.endsAt || Infinity) || a.name.localeCompare(b.name) : b.endsAt - a.endsAt || a.name.localeCompare(b.name);
};

const FILTERS = [
  { id: 'all', label: 'All events', has: () => true },
  { id: 'open', label: 'Open now', has: (e) => !e.gone && e.state === 'open' },
  { id: 'before', label: 'Not open yet', has: (e) => !e.gone && e.state === 'before' },
  { id: 'closed', label: 'Closed', has: (e) => e.gone || e.state === 'closed' },
];

function EventList({ showToast, onOpen }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    setBusy('load');
    try {
      setData(await api('/api/admin?action=feedback'));
      setError('');
    } catch (err) {
      setError(err.message);
    }
    setBusy('');
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const setMode = async (event, settings) => {
    setBusy(event.id);
    try {
      await post('feedback-settings', { eventId: event.id, settings });
      showToast(settings.mode === 'open' ? `Feedback for ${event.name} is open.` : `Feedback for ${event.name} is closed.`);
      await load();
    } catch (err) {
      showToast(err.message, 'error');
      setBusy('');
    }
  };
  const saveQuestions = async (questions) => {
    try {
      setData(await post('feedback-settings', { settings: { questions } }));
      setEditing(false);
      showToast('Questions saved.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const events = data ? [...data.events].sort(inOrder) : [];
  const shown = events.filter(FILTERS.find((f) => f.id === filter).has);
  return (
    <>
      <PageHeader
        title="Event feedback"
        text={`Feedback opens by itself when an event is over and closes after ${OPEN_DAYS} days. Press Results for the answers, the QR code and the emails of an event.`}
      >
        <Button icon={RefreshCw} spin={busy === 'load'} onClick={load}>Refresh</Button>
        <Button icon={MessageSquareText} disabled={!data} onClick={() => setEditing(true)}>Change questions</Button>
      </PageHeader>
      {editing && <UsualQuestions questions={data.questions} onSave={saveQuestions} onClose={() => setEditing(false)} />}
      {error ? (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
      ) : !events.length ? (
        <div className="adm-list adm-empty">{data ? 'No events yet. Add one under Events or the fest.' : 'Loading...'}</div>
      ) : (
        <>
          <Tabs label="Show events" value={filter} onChange={setFilter} items={FILTERS.map((f) => ({ ...f, count: events.filter(f.has).length }))} />
          {!shown.length && <div className="adm-list adm-empty">No events in this list.</div>}
          {shown.length > 0 && (
            <Arranged rows={shown} fields={feedbackEventFields} placeholder="Search events" usual="Open ones first">
              {(rows) => (
                <PickList>
                  {rows.map((e) => (
                    <PickRow
                      key={e.id}
                      name={e.name}
                      title={<><div className="adm-cell-line"><strong>{e.name}</strong></div><div className="adm-muted">{e.date || 'No date'}</div></>}
                      info={(
                        <>
                          <div>{e.people || e.answered ? `${e.answered} of ${Math.max(e.people, e.answered)} answered` : 'Nobody registered'}</div>
                          {e.average !== null && <div className="adm-muted">{outOfFive(e.average)} of 5 stars</div>}
                        </>
                      )}
                      status={e.gone
                        ? <StateBadge event={e} />
                        : <StatusSelect what="Feedback" name={e.name} value={e.state} choices={stateChoices(e)} disabled={busy === e.id} onPick={(mode) => setMode(e, { mode })} />}
                      button={<Button size="sm" icon={Star} onClick={() => onOpen(e.id)} aria-label={`Results: ${e.name}`}>Results</Button>}
                    />
                  ))}
                </PickList>
              )}
            </Arranged>
          )}
        </>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- one event: results */

/** How often each answer was given. Every bar is a share of all answers to this question. */
function Bars({ bars, count }) {
  return (
    <ul className="adm-fb-bars">
      {bars.map((b) => {
        const share = count ? Math.round((b.count / count) * 100) : 0;
        return (
          <li key={b.label} title={`${b.label}: ${b.count} of ${count} (${share}%)`}>
            <span>{b.label}</span>
            <i aria-hidden="true"><b style={{ width: `${share}%` }} /></i>
            <strong>{b.count}</strong>
          </li>
        );
      })}
    </ul>
  );
}

const SHOWN = 5;
function Written({ texts }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="adm-fb-texts">
        {(all ? texts : texts.slice(0, SHOWN)).map((t, i) => (
          <li key={i}>
            <p>{t.value}</p>
            <span>{t.name || 'Name hidden'}</span>
          </li>
        ))}
      </ul>
      {texts.length > SHOWN && <Button size="sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${texts.length}`}</Button>}
    </>
  );
}

function Results({ data, questions }) {
  const { event, answers, waiting } = data;
  const overall = [...STARS].reverse().map((n) => ({ label: one(n, 'star'), count: answers.filter((a) => a.rating === n).length }));
  const results = useMemo(() => tally(answers, questions).filter((q) => q.count), [answers, questions]);
  if (!answers.length) {
    return (
      <div className="adm-list adm-empty">
        {event.state === 'open'
          ? 'No feedback yet. Show the QR code at the end of the event, or email the participants.'
          : event.state === 'before'
            ? 'No feedback yet. It opens after the event.'
            : 'Nobody gave feedback for this event.'}
      </div>
    );
  }
  const people = Math.max(event.people, event.answered);
  return (
    <>
      <div className="adm-fb-figures">
        <div><span>Average for the event</span><strong>{outOfFive(event.average)}</strong><span>of 5 stars</span></div>
        <div><span>Answered</span><strong>{event.answered}</strong><span>of {one(people, 'participant')} ({Math.round((event.answered / people) * 100)}%)</span></div>
        <div><span>Not answered yet</span><strong>{people - event.answered}</strong><span>{waiting.length} of them can be emailed</span></div>
      </div>
      <div className="adm-fb-grid">
        <section className="adm-card">
          <div className="adm-fb-head"><h3>The event overall</h3><span>{outOfFive(event.average)} of 5</span></div>
          <Bars bars={overall} count={answers.length} />
        </section>
        {results.filter((q) => q.bars).map((q) => (
          <section key={q.id} className="adm-card">
            <div className="adm-fb-head"><h3>{q.label}</h3><span>{q.average ? `${outOfFive(q.average)} of 5` : one(q.count, 'answer')}</span></div>
            <Bars bars={q.bars} count={q.count} />
          </section>
        ))}
        {results.filter((q) => q.texts).map((q) => (
          <section key={q.id} className="adm-card is-wide">
            <div className="adm-fb-head"><h3>{q.label}</h3><span>{one(q.count, 'answer')}</span></div>
            <Written texts={q.texts} />
          </section>
        ))}
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- one event: each answer */

const wordsIn = (a) => [a.name, a.rollNo, a.team, ...a.answers.map((x) => x.value)].join(' ');

function EachAnswer({ answers, onChanged, showToast }) {
  const arrange = useArrange({ onFilter: () => setPicked(new Set()) });
  const [openId, setOpenId] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const del = useDelete({
    remove: (ids) => post('delete', { kind: 'feedback', ids }),
    note: 'The answers are deleted from the results. While feedback is open, the same person can send it again.',
    showToast,
    onDone: () => {
      setPicked(new Set());
      onChanged();
    },
  });
  if (!answers.length) return <div className="adm-list adm-empty">No feedback yet.</div>;
  const newest = [...answers].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const tools = arrange({ rows: newest, fields: feedbackFields(answers), searchOf: wordsIn });
  const { rows } = tools;
  const ticked = rows.filter((a) => picked.has(a.id));
  const toDelete = (a) => ({ id: a.id, name: a.hidden ? `the feedback of ${fmtShortDate(a.at)} (name hidden)` : `the feedback of ${a.name || 'a participant'}` });
  return (
    <>
      <ListTools tools={tools} placeholder="Search names and answers" usual="Newest first" />
      {!rows.length && <NothingFound />}
      {rows.length > 0 && (
        <PickList badges ids={rows.map((a) => a.id)} picked={picked} setPicked={setPicked}>
          {rows.map((a) => {
            const name = a.hidden ? 'Name hidden' : a.name || 'Participant';
            const written = a.answers.filter((x) => x.type === 'textarea');
            return (
              <PickRow
                key={a.id}
                id={a.id}
                name={toDelete(a).name}
                title={(
                  <>
                    <div className="adm-cell-line">{a.hidden && <EyeOff className="w-4 h-4" aria-hidden="true" />}<strong>{name}</strong></div>
                    <div className="adm-muted">{[a.rollNo, a.team && `Team ${a.team}`, fmtShortDate(a.at)].filter(Boolean).join(' · ')}</div>
                  </>
                )}
                info={written.some((x) => x.value) && <div className="line-clamp-2">{written.map((x) => x.value).filter(Boolean).join(' ')}</div>}
                status={<Badge tone={a.rating >= 4 ? 'ok' : a.rating <= 2 ? 'bad' : 'wait'} icon={Star}>{a.rating} of 5 stars</Badge>}
                open={openId === a.id}
                onOpen={() => setOpenId(openId === a.id ? '' : a.id)}
              >
                <div className="adm-panel adm-person">
                  <OpenHead name={name} onDelete={() => del.ask([toDelete(a)])} />
                  <div className="adm-answers">
                    <dl className="is-short">
                      <div><dt>The event overall</dt><dd>{a.rating} of 5, {RATING_WORDS[a.rating].toLowerCase()}</dd></div>
                      {a.answers.filter((x) => x.type !== 'textarea').map((x) => (
                        <div key={x.id}><dt>{x.label}</dt><dd>{x.type === 'rating' ? `${x.value} of 5` : x.value}</dd></div>
                      ))}
                    </dl>
                    {written.length > 0 && <dl>{written.map((x) => <div key={x.id}><dt>{x.label}</dt><dd>{x.value}</dd></div>)}</dl>}
                  </div>
                </div>
              </PickRow>
            );
          })}
        </PickList>
      )}
      {ticked.length > 0 && (
        <PickBar count={ticked.length} onClear={() => setPicked(new Set())}>
          <DeleteTicked rows={ticked.map(toDelete)} onAsk={del.ask} />
        </PickBar>
      )}
      {del.dialog}
    </>
  );
}

/* ---------------------------------------------------------------- one event: settings */

function EventSettings({ data, onSave }) {
  const { event, settings, usual, checkedIn } = data;
  const [form, setForm] = useState({ ...settings, own: Boolean(settings.questions), questions: settings.questions || usual });
  const set = (patch) => setForm({ ...form, ...patch });
  const submit = (e) => {
    e.preventDefault();
    const { mode, onlyCheckedIn, certificate, own, questions } = form;
    onSave({ mode, onlyCheckedIn, certificate, questions: own ? questions : null }, 'Settings saved.');
  };
  return (
    <EditorForm title="Settings for this event" onSubmit={submit} saveLabel="Save settings">
      <Field
        wide
        label="When is feedback open?"
        value={form.mode}
        onChange={(mode) => set({ mode })}
        options={[['', `By itself after the event, for ${OPEN_DAYS} days`], ['open', 'Open now, until I close it'], ['closed', 'Closed']]}
        note={event.endsAt ? undefined : 'This event has no date, so feedback does not open by itself. Choose "Open now" when the event is over.'}
      />
      <div className="adm-wide adm-fb-switch">
        <label className="adm-check">
          <input type="checkbox" checked={form.certificate} onChange={(e) => set({ certificate: e.target.checked })} />
          The certificate opens only after feedback
        </label>
        <span className="adm-muted">This works best to get everyone&apos;s feedback. Once feedback is closed, all certificates open.</span>
      </div>
      <div className="adm-wide adm-fb-switch">
        <label className="adm-check">
          <input type="checkbox" checked={form.onlyCheckedIn} onChange={(e) => set({ onlyCheckedIn: e.target.checked })} />
          Only people who were checked in at the entry may answer
        </label>
        <span className="adm-muted">{one(checkedIn, 'pass is', 'passes are')} checked in for this event. Use it only if every pass was scanned.</span>
      </div>
      <Field
        wide
        label="Questions"
        value={form.own ? 'own' : 'usual'}
        onChange={(v) => set({ own: v === 'own' })}
        options={[['usual', 'The usual questions'], ['own', 'Own questions for this event']]}
      />
      {form.own && <QuestionsEditor questions={form.questions} onChange={(questions) => set({ questions })} />}
    </EditorForm>
  );
}

/* ---------------------------------------------------------------- one event: emails */

function EmailCard({ event, waiting, sending, onSend, onClose }) {
  const fresh = waiting.filter((w) => !w.askedAt);
  const before = waiting.length - fresh.length;
  const [again, setAgain] = useState(!fresh.length);
  const chosen = again ? waiting : fresh;
  return (
    <section className="adm-card adm-card--edit">
      <div className="adm-card-head">
        <h3>Email those who have not answered</h3>
        <Button size="icon" icon={X} aria-label="Close" title="Close" disabled={Boolean(sending)} onClick={onClose} />
      </div>
      <p className="adm-head-text">
        Each email has a button that opens the form for {event.name} without signing in. Teammates have no email here, so whoever registered a team also gets a link to pass on.
      </p>
      {before > 0 && (
        <label className="adm-check">
          <input type="checkbox" checked={again} disabled={Boolean(sending)} onChange={(e) => setAgain(e.target.checked)} />
          Also remind {before === 1 ? 'the one person' : `the ${before} people`} you emailed before
        </label>
      )}
      <div className="adm-form-actions">
        <Button disabled={Boolean(sending)} onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={Send} disabled={Boolean(sending) || !chosen.length} onClick={() => onSend(chosen.map((w) => w.id))}>
          {sending || `Send ${one(chosen.length, 'email')}`}
        </Button>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- one event */

/** Answers may start with = or +, which a spreadsheet would run as a formula. */
const cell = (v) => (/^[=+\-@\t\r]/.test(String(v ?? '')) ? `'${v}` : v);

function OneEvent({ eventId, showToast, onBack }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('results');
  const [mailing, setMailing] = useState(false);
  const [sending, setSending] = useState('');
  const [version, setVersion] = useState(0); // saved settings start a fresh form

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setData(await api(`/api/admin?action=feedback&event=${encodeURIComponent(eventId)}`));
      setError('');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }, [eventId]);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (settings, message) => {
    setBusy(true);
    try {
      setData(await post('feedback-settings', { eventId, settings }));
      setVersion((n) => n + 1);
      showToast(message);
    } catch (err) {
      showToast(err.message, 'error');
    }
    setBusy(false);
  };

  const sendEmails = async (ids) => {
    let sent = 0;
    const failed = [];
    try {
      for (let i = 0; i < ids.length; i += 20) {
        setSending(`${i} of ${ids.length} sent...`);
        const out = await post('feedback-ask', { eventId, ids: ids.slice(i, i + 20) });
        sent += out.sent;
        failed.push(...out.failed);
        setData(out);
      }
      if (failed.length) showToast(`${one(sent, 'email')} sent. Not sent: ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? ` and ${failed.length - 5} more` : ''}.`, 'error');
      else showToast(`${one(sent, 'email')} sent.`);
      setMailing(false);
    } catch (err) {
      showToast(`${err.message}${sent ? ` ${one(sent, 'email')} sent before that.` : ''}`, 'error');
    }
    setSending('');
  };

  const back = <BackLink onClick={onBack}>All events</BackLink>;
  if (!data) {
    return (
      <>
        {back}
        <PageHeader title="Event feedback" />
        <div className="adm-list adm-empty">{error || 'Loading...'}</div>
      </>
    );
  }

  const { event, answers, waiting, settings, usual, canEmail } = data;
  const questions = settings.questions || usual;
  const exportCsv = () => {
    const asked = tally(answers, questions);
    const rows = answers.map((a) => [
      a.hidden ? 'Name hidden' : a.name, a.rollNo, a.team, fmtShortDate(a.at), a.rating, ...asked.map((q) => a.answers.find((x) => x.id === q.id)?.value ?? ''),
    ]);
    const heads = ['Name', 'Roll number', 'Team', 'Date', 'The event overall (1 to 5)', ...asked.map((q) => q.label)];
    downloadTextFile(`feedback-${event.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, `\ufeff${toCsv([heads, ...rows].map((r) => r.map(cell)))}`, 'text/csv;charset=utf-8');
  };
  const isOpen = event.state === 'open';
  const cannotEmail = !canEmail ? 'Emails are not set up on this server.' : !isOpen ? 'Open feedback first.' : !waiting.length ? 'Everyone with an email has answered.' : '';
  const changeTab = (next) => leaveOk() && setTab(next);

  return (
    <>
      {back}
      <PageHeader title={event.name} text={[event.date, one(event.people, 'participant')].filter(Boolean).join(' · ')}>
        <Button icon={RefreshCw} spin={busy} onClick={() => leaveOk() && load()}>Refresh</Button>
        <Button icon={Download} disabled={!answers.length} onClick={exportCsv}>Export CSV</Button>
      </PageHeader>
      {!event.gone && (
        <div className="adm-card">
          <Task
            title="Feedback form"
            badge={<StateBadge event={event} />}
            text={isOpen ? 'Whoever took part can answer now: on their dashboard or with the QR code.' : event.state === 'closed' ? 'Nobody can answer any more.' : event.endsAt ? 'It opens by itself when the event is over.' : 'This event has no date. Open the form when the event is over.'}
          >
            <QrButton size="" path={feedbackAddress(event.id)} name={`Feedback: ${event.name}`} caption={`How was ${event.name}?`} />
            <Button
              variant={isOpen ? 'secondary' : 'success'}
              icon={isOpen ? Lock : LockOpen}
              disabled={busy}
              onClick={() => leaveOk() && save({ mode: isOpen ? 'closed' : 'open' }, isOpen ? 'Feedback is closed.' : 'Feedback is open.')}
            >
              {isOpen ? 'Close feedback' : 'Open feedback'}
            </Button>
          </Task>
          <Task title="Ask those who have not answered" text={cannotEmail || `${one(waiting.length, 'person', 'people')} can get an email with a button that opens the form.`}>
            <Button variant={cannotEmail ? 'secondary' : 'primary'} icon={Mail} disabled={Boolean(cannotEmail) || mailing} onClick={() => setMailing(true)}>
              Email ({waiting.length})
            </Button>
          </Task>
        </div>
      )}
      {mailing && <EmailCard event={event} waiting={waiting} sending={sending} onSend={sendEmails} onClose={() => setMailing(false)} />}
      <Tabs
        label="Feedback"
        value={tab}
        onChange={changeTab}
        items={[{ id: 'results', label: 'Results' }, { id: 'answers', label: 'Each answer', count: answers.length }, ...(event.gone ? [] : [{ id: 'settings', label: 'Settings' }])]}
      />
      {tab === 'results' && <Results data={data} questions={questions} />}
      {tab === 'answers' && <EachAnswer answers={answers} onChanged={load} showToast={showToast} />}
      {tab === 'settings' && <EventSettings key={version} data={data} onSave={save} />}
    </>
  );
}

/** Feedback after events. The event that is open is kept in the address: /admin?tab=feedback&item=<event> */
export function FeedbackAdmin({ showToast, place, setPlace }) {
  if (place.item) {
    return <OneEvent key={place.item} eventId={place.item} showToast={showToast} onBack={() => setPlace({ tab: 'feedback' }, true)} />;
  }
  return <EventList showToast={showToast} onOpen={(item) => setPlace({ tab: 'feedback', item }, true)} />;
}
