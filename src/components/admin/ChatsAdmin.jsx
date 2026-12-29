import React, { useCallback, useEffect, useState } from 'react';
import { Ban, Check, Copy, ExternalLink, Mail, Pencil, RefreshCw, Send, Trash2, Undo2 } from 'lucide-react';
import { useSiteData } from '../../context/SiteDataContext';
import { api } from '../../utils/api';
import ContentForm from './ContentForm';
import { Actions, Badge, Button, Facts, OpenHead, PageHeader, PickList, PickRow, Tabs } from './AdminUI';
import { Arranged, WEBSITE_ORDER } from './ListTools';
import { personFields } from './listFields';

/** Chat with a Student: who answers, reported chats, and the rules that keep spam out. */

const load = (action, params = {}) => api(`/api/chat?${new URLSearchParams({ action, ...params })}`);
const post = (action, body) => api(`/api/chat?action=${action}`, { method: 'POST', body });
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const time = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const upTo = (list, last) => [...list.map((n) => [n, n]), ...(last ? [last] : [])];
const at = (key, label, type, more = {}) => ({ key, at: `chatSettings.${key}`, label, type, ...more });
const RULES = {
  hint: 'The first message is always a question. Nobody can write a second one until the student replies.',
  manage: [{ tab: 'pages', page: 'chat' }, 'Change the words on the chat page and in the chat window'],
  fields: [
    at('on', 'Chat is open', 'toggle', { wide: true, note: 'Off: nobody can send messages. Everyone can still read their chats.' }),
    at('newPerDay', 'New students one visitor can write to in a day', 'select', { options: upTo(['1', '2', '3', '5', '10']) }),
    at('newPerStudent', 'New questions a student gets in a day', 'select', {
      options: upTo(['1', '2', '3', '5', '10', '20']), note: 'Each student can choose another number.',
    }),
    at('inARow', 'Messages in a row without a reply', 'select', { options: upTo(['1', '2', '3', '5', '10']) }),
    at('reportsToPause', 'Reports until someone is paused by itself', 'select', {
      options: upTo(['1', '2', '3', '5'], ['1000', 'Never']), note: 'From different students. You can undo it under Reports.',
    }),
    at('blockedWords', 'Words that cannot be sent (one per line)', 'lines'),
    at('replies', 'Ready replies for students (one per line)', 'lines', { note: 'Shown above the message box when a new question comes in.' }),
    at('who', '"I am a" choices for visitors (one per line)', 'lines', { required: true }),
    at('reasons', 'Reasons to report a chat (one per line)', 'lines', { required: true }),
  ],
};

const STATES = {
  'no-email': ['No email yet'],
  'not-invited': ['Not invited', 'wait'],
  invited: ['Invited', 'info'],
  ready: ['Taking questions', 'ok'],
  away: ['On a break', 'wait'],
};

function EmailBox({ person, busy, onSave, label }) {
  const [email, setEmail] = useState('');
  return (
    <form
      className="adm-chat-email"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(email.trim());
      }}
    >
      <input
        type="email" required className="adm-input" placeholder="Their email" aria-label={`Email of ${person.name}`}
        value={email} onChange={(e) => setEmail(e.target.value)}
      />
      <Button type="submit" size="sm" variant="primary" disabled={busy}>{label}</Button>
    </form>
  );
}

function Students({ data, busy, act, setPlace }) {
  const { siteData, updateSection } = useSiteData();
  const [openId, setOpenId] = useState('');
  const states = new Map(data.people.map((p) => [p.personId, p]));

  const invite = (person) =>
    act(person.id, () => post('admin-invite', { personId: person.id, how: 'email' }), `Invitation sent to ${person.name}.`);
  const copy = (person) =>
    act(person.id, async () => {
      const { link } = await post('admin-invite', { personId: person.id, how: 'link' });
      const words = `Hi ${person.name}, students would like to ask you questions on the CBIT IETE website. Open this link to start: ${link}\n\nThe link is only for you, so please do not share it.`;
      try {
        await navigator.clipboard.writeText(words);
      } catch {
        window.prompt('Copy this message and send it to the student:', words);
      }
    }, 'Invitation copied. Send it to the student on WhatsApp.');
  const saveEmail = (person, email) =>
    act(person.id, async () => {
      const saved = await updateSection(
        'directory',
        (list) => list.map((p) => (p.id === person.id ? { ...p, email } : p)),
        `Email of ${person.name}`
      );
      if (!saved) throw new Error('The email could not be saved.');
      if (data.emailWorks) await post('admin-invite', { personId: person.id, how: 'email' });
    }, data.emailWorks ? `Invitation sent to ${person.name}.` : 'Email saved. Now copy the invitation link.');

  const chatOf = (person) => states.get(person.id) || { state: person.email ? 'not-invited' : 'no-email', chats: 0, waiting: 0 };

  if (!siteData.directory.length) return <p className="adm-empty">Nobody is listed yet. Add students under People.</p>;
  return (
    <Arranged rows={siteData.directory} fields={personFields({ states: STATES, chatOf })} placeholder="Search by name, post, batch or area" {...WEBSITE_ORDER}>
      {(rows) => (
        <PickList badges>
          {rows.map((person) => {
            const now = chatOf(person);
            const [label, tone] = STATES[now.state];
            const joined = now.state === 'ready' || now.state === 'away';
            const isOpen = openId === person.id;
            const next = {
              'no-email': 'Add their email first. Then they get an invitation.',
              'not-invited': 'Send the invitation by email, or copy the link and send it yourself, for example on WhatsApp.',
              invited: `Invited on ${day(now.invitedAt)}. They have not opened the invitation yet.`,
            }[now.state];
            return (
              <PickRow
                key={person.id}
                name={person.name}
                title={<><div className="adm-cell-line"><strong>{person.name}</strong></div><div className="adm-muted">{person.title}</div></>}
                info={joined
                  ? (
                    <>
                      <div>{now.chats} chat{now.chats === 1 ? '' : 's'}</div>
                      {now.waiting > 0 && <div className="adm-warn">{now.waiting} waiting for a reply</div>}
                    </>
                  )
                  : <div className="adm-muted">{person.email || 'Add an email to invite them'}</div>}
                status={<Badge tone={tone}>{label}</Badge>}
                open={isOpen}
                onOpen={() => setOpenId(isOpen ? '' : person.id)}
              >
                <div className="adm-panel adm-person">
                  <OpenHead name={person.name} email={person.email} />
                  {next && <p>{next}</p>}
                  {now.state === 'no-email' && (
                    <EmailBox person={person} busy={busy === person.id} label={data.emailWorks ? 'Save and invite' : 'Save'} onSave={(email) => saveEmail(person, email)} />
                  )}
                  {joined && (
                    <Facts
                      items={[
                        ['Chats', `${now.chats}${now.waiting ? `, ${now.waiting} waiting for a reply` : ''}`],
                        ['Told about new messages', now.popUps ? 'With pop-ups' : 'By email only'],
                      ]}
                    />
                  )}
                  <div className="adm-person-do">
                    {!joined && now.state !== 'no-email' && (
                      <>
                        <Button
                          size="sm" icon={Send} variant={now.state === 'invited' ? 'secondary' : 'primary'}
                          disabled={busy === person.id || !data.emailWorks} onClick={() => invite(person)}
                        >
                          {now.state === 'invited' ? 'Send again' : 'Send invite'}
                        </Button>
                        <Button size="sm" icon={Copy} disabled={busy === person.id} onClick={() => copy(person)}>Copy link</Button>
                      </>
                    )}
                    <Button size="sm" icon={Pencil} onClick={() => setPlace({ tab: 'directory', item: person.id })} aria-label={`Edit ${person.name}`}>Edit person</Button>
                  </div>
                </div>
              </PickRow>
            );
          })}
        </PickList>
      )}
    </Arranged>
  );
}

function Report({ item, busy, act }) {
  const { report, askerName, personName, askerWho } = item;
  const byStudent = report.by === 'student';
  const [chat, setChat] = useState(null);
  const [open, setOpen] = useState(!report.done);
  useEffect(() => {
    if (open && !chat) load('admin-chat', { id: item.id }).then(setChat, (err) => setChat({ problem: err.message, messages: [] }));
  }, [open, chat, item.id]);
  const close = (result, pause, words) => act(item.id, () => post('admin-report', { id: item.id, result, pause }), words);

  return (
    <section className="adm-card adm-report">
      <div className="adm-card-head">
        <h3>{report.reason}</h3>
        {report.done ? <Badge tone="ok" icon={Check}>{report.done === 'fine' ? 'Nothing wrong' : 'Done'}</Badge> : <Badge tone="new">New</Badge>}
      </div>
      <p>
        <strong>{byStudent ? personName : askerName}</strong> reported <strong>{byStudent ? askerName : personName}</strong> on {time(report.at)}.
        {report.note && <> They wrote: “{report.note}”</>}
      </p>
      {open && (
        <>
          <div className="adm-chat" tabIndex={0} role="region" aria-label="Reported chat">
            {!chat && <p className="adm-muted">Loading the chat...</p>}
            {chat?.problem && <p className="adm-problem">{chat.problem}</p>}
            {chat?.messages.map((m) => (
              <div key={m.id} className={m.asker ? undefined : 'is-student'}>
                <strong>{m.name}</strong> <time>{time(m.at)}</time>
                <p>{m.text}</p>
              </div>
            ))}
          </div>
          <p className="adm-muted">
            {askerName}{askerWho && ` (${askerWho})`}{chat?.askerEmail && `, ${chat.askerEmail}`}
          </p>
        </>
      )}
      <div className="adm-form-actions">
        <Button onClick={() => setOpen(!open)}>{open ? 'Hide chat' : 'Read chat'}</Button>
        {report.done ? (
          <>
            <Button icon={Undo2} disabled={busy} onClick={() => close('open', false, 'Report opened again.')}>Open again</Button>
            <Button
              variant="danger" icon={Trash2} disabled={busy}
              onClick={() => window.confirm('Delete this chat for both people? This cannot be undone.') && act(item.id, () => post('admin-delete', { id: item.id }), 'Chat deleted.')}
            >
              Delete chat
            </Button>
          </>
        ) : (
          <>
            <Button disabled={busy} onClick={() => close('fine', false, 'Report closed.')}>Nothing wrong</Button>
            {byStudent && !item.askerPaused ? (
              <Button
                variant="danger" icon={Ban} disabled={busy}
                onClick={() => window.confirm(`Pause ${askerName}? They cannot write to any student until you allow it again.`) && close('handled', true, `${askerName} is paused.`)}
              >
                Pause {askerName}
              </Button>
            ) : (
              <Button variant="primary" icon={Check} disabled={busy} onClick={() => close('handled', false, 'Report closed.')}>Mark as done</Button>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function Reports({ data, busy, act }) {
  return (
    <>
      <p className="adm-muted">Chats are private. You can read one only after someone in it reports it.</p>
      {data.reports.length === 0 && <p className="adm-empty">No reported chats.</p>}
      {data.reports.map((item) => <Report key={`${item.id}-${item.report.done || ''}`} item={item} busy={busy === item.id} act={act} />)}
      {data.paused.length > 0 && (
        <>
          <h3 className="adm-section-title is-plain">Paused people</h3>
          <div className="adm-list">
            {data.paused.map((u) => (
              <div key={u.id} className="adm-item">
                <div className="adm-item-body">
                  <div>
                    <h3>{u.name || u.email}</h3>
                    <div>{[u.name && u.email, `Paused ${u.by === 'admin' ? 'by an admin' : 'after reports'}${u.at ? ` on ${day(u.at)}` : ''}`].filter(Boolean).join(' · ')}</div>
                  </div>
                </div>
                <Actions>
                  <Button size="sm" icon={Undo2} disabled={busy === u.id} onClick={() => act(u.id, () => post('admin-unpause', { userId: u.id }), 'They can chat again.')}>
                    Allow again
                  </Button>
                </Actions>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

export function ChatsAdmin({ place, setPlace, showToast }) {
  const { siteData } = useSiteData();
  const view = ['reports', 'rules'].includes(place.view) ? place.view : 'students';
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState('');

  const reload = useCallback(async () => {
    setBusy('all');
    try {
      setData(await load('admin'));
      setProblem('');
    } catch (err) {
      setProblem(err.message);
    }
    setBusy('');
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);

  /** One action at a time, then the lists are read again. */
  const act = async (id, job, words) => {
    setBusy(id);
    try {
      await job();
      showToast(words);
    } catch (err) {
      showToast(err.message, 'error');
    }
    await reload();
  };

  return (
    <>
      <PageHeader title="Chats" text="Private chats between visitors and the students listed under People.">
        <Button icon={RefreshCw} spin={busy === 'all'} onClick={reload}>Refresh</Button>
        <a href="/chat-with-a-student" target="_blank" rel="noreferrer" className="adm-btn adm-btn--secondary"><ExternalLink aria-hidden="true" /> View page</a>
      </PageHeader>
      <Tabs
        label="Part of the chats"
        value={view}
        onChange={(next) => setPlace({ tab: 'chats', view: next }, true)}
        items={[
          { id: 'students', label: 'Students' },
          { id: 'reports', label: 'Reports', count: data?.openReports || undefined },
          { id: 'rules', label: 'Rules' },
        ]}
      />
      {data && !data.emailWorks && (
        <p className="adm-problem is-warning">
          <Mail aria-hidden="true" />
          Emails are not set up on this server, so visitors cannot get their sign-in code. Add BREVO_API_KEY in your hosting settings (Render).
        </p>
      )}
      {!siteData.chatSettings.on && view !== 'rules' && <p className="adm-problem is-warning">Chat is switched off. Open it again under Rules.</p>}
      {problem && <p className="adm-problem" role="alert">{problem}</p>}
      {view === 'rules' && <ContentForm title="Chat rules" section={RULES} setPlace={setPlace} />}
      {view !== 'rules' && !data && !problem && <p className="adm-empty">Loading...</p>}
      {view === 'students' && data && (
        <>
          <p className="adm-muted">A student gets a Send Message button on the website after they accept the invitation.</p>
          <Students data={data} busy={busy} act={act} setPlace={setPlace} />
        </>
      )}
      {view === 'reports' && data && <Reports data={data} busy={busy} act={act} />}
    </>
  );
}
