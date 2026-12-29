import React, { useState } from 'react';
import { Check, Download, MessageCircle, RefreshCw, Undo2, X } from 'lucide-react';
import { api } from '../../utils/api';
import { downloadTextFile } from '../../utils/cmsExport';
import { useSiteData } from '../../context/SiteDataContext';
import { Empty, fmtDate, useAction, useRecords } from './AdminRecords';
import { Button, Facts, OpenHead, PageHeader, PickList, PickRow, Tabs } from './AdminUI';
import { Arranged } from './ListTools';
import { messageFields, profileFields } from './listFields';
import { StatusSelect, sendStatus } from './Status';
import { toCsv } from './memberHelpers';

/** Admin → Inbox: what people sent through the website. A short line for each, the rest behind "Open". */

const MESSAGE_STATUS = [['new', 'New', 'wait'], ['handled', 'Handled', 'ok']];
const PROFILE_STATUS = [['pending', 'Waiting', 'wait'], ['approved', 'Listed', 'ok'], ['rejected', 'Declined', 'bad']];
const typeOf = (m) => (m.category === 'join' ? (m.pitchMode === 'pitch' ? 'Project Pitch' : 'Wing Join') : m.category === 'seat' ? 'Seat request' : 'Message');
const MESSAGE_FIELDS = messageFields({ statuses: MESSAGE_STATUS, typeOf });
const PROFILE_FIELDS = profileFields(PROFILE_STATUS);
const messageWords = (m) => [m.senderName, m.projectTitle, m.personName, m.topic, m.rollNo, m.college, m.senderContact, m.teamMembers, m.message].join(' ');

function MessageRow({ message: m, open, busy, onOpen, onStatus, onDelete }) {
  const name = m.projectTitle || m.senderName;
  const isNew = m.status === 'new';
  return (
    <PickRow
      name={name}
      title={(
        <>
          <div className="adm-cell-line"><strong>{name}</strong></div>
          <div className="adm-muted">{[typeOf(m), m.projectTitle && `by ${m.senderName}`, m.personName && `to ${m.personName}`].filter(Boolean).join(' · ')}</div>
        </>
      )}
      info={(
        <>
          <div className="line-clamp-1">{m.message}</div>
          <div className="adm-muted">{fmtDate(m.createdAt)}</div>
        </>
      )}
      status={<StatusSelect name={name} value={m.status} choices={MESSAGE_STATUS} disabled={busy} onPick={onStatus} />}
      open={open}
      onOpen={onOpen}
    >
      <div className="adm-panel adm-person">
        <OpenHead name={m.senderName} email={/^\S+@\S+$/.test(m.senderContact || '') ? m.senderContact : ''} busy={busy} onDelete={onDelete} />
        <p className="adm-letter">{m.message}</p>
        {(m.links?.length > 0 || m.attachments?.length > 0) && (
          <div className="adm-links">
            {(m.links || []).map((link, i) => (
              <a key={i} className="adm-link" href={link.url} target="_blank" rel="noopener noreferrer">{link.label || link.url}</a>
            ))}
            {(m.attachments || []).map((file) => (
              <a key={file.fileId} className="adm-link" href={`/api/admin?action=pitch-file&id=${encodeURIComponent(m.id)}&fileId=${encodeURIComponent(file.fileId)}`} target="_blank" rel="noopener noreferrer">
                {file.fileName}{file.size ? ` (${Math.max(1, Math.round(file.size / 1024))} KB)` : ''}
              </a>
            ))}
          </div>
        )}
        <Facts
          items={[
            ['Reply to', m.senderContact],
            ['Sent to', [m.personName, m.topic].filter(Boolean).join(' · ')],
            ['Received', fmtDate(m.createdAt)],
            ...(m.rollNo ? [['Roll number', m.rollNo]] : []),
            ...(m.college ? [['College', m.college]] : []),
            ...(m.teamMembers ? [['Team', m.teamMembers]] : []),
          ]}
        />
        <div className="adm-person-do">
          <Button size="sm" variant={isNew ? 'primary' : 'secondary'} icon={isNew ? Check : Undo2} disabled={busy} onClick={() => onStatus(isNew ? 'handled' : 'new')}>
            {isNew ? 'Mark handled' : 'Mark as new'}
          </Button>
        </div>
      </div>
    </PickRow>
  );
}

function ProfileRow({ profile: p, open, busy, onOpen, onStatus, onDelete, onChats }) {
  return (
    <PickRow
      name={p.name}
      title={(
        <>
          <div className="adm-cell-line"><strong>{p.name}</strong></div>
          <div className="adm-muted">{[p.roleType, p.title, p.batch].filter(Boolean).join(' · ')}</div>
        </>
      )}
      info={(
        <>
          <div className="line-clamp-1">{p.topics || p.bio}</div>
          <div className="adm-muted">{fmtDate(p.createdAt)}</div>
        </>
      )}
      status={<StatusSelect name={p.name} value={p.status} choices={PROFILE_STATUS} disabled={busy} onPick={onStatus} />}
      open={open}
      onOpen={onOpen}
    >
      <div className="adm-panel adm-person">
        <OpenHead name={p.name} email={p.email} busy={busy} onDelete={onDelete} />
        <p className="adm-letter">{p.bio}</p>
        {(p.linkedin || p.instagram) && (
          <div className="adm-links">
            {p.linkedin && <a href={p.linkedin} target="_blank" rel="noreferrer" className="adm-link">LinkedIn</a>}
            {p.instagram && <a href={p.instagram} target="_blank" rel="noreferrer" className="adm-link">Instagram</a>}
          </div>
        )}
        <Facts items={[['Topics', p.topics], ['Area', p.wing], ['Asked on', fmtDate(p.createdAt)]]} />
        <div className="adm-person-do">
          {p.status === 'approved'
            ? <Button size="sm" icon={MessageCircle} onClick={onChats}>Open Chats</Button>
            : <Button size="sm" variant="primary" icon={Check} disabled={busy} onClick={() => onStatus('approved')}>Approve &amp; list</Button>}
          {p.status === 'pending' && <Button size="sm" icon={X} disabled={busy} onClick={() => onStatus('rejected')}>Decline</Button>}
        </div>
      </div>
    </PickRow>
  );
}

export function InboxAdmin({ showToast, setPlace }) {
  const { applyServerChange } = useSiteData();
  const messages = useRecords('message');
  const profiles = useRecords('profile');
  const [view, setView] = useState('requests');
  const [openId, setOpenId] = useState('');
  const [busyId, act] = useAction(showToast);

  const isRequest = (m) => m.category === 'seat' || m.category === 'join';
  const chats = messages.records.filter((m) => !isRequest(m));
  const requests = messages.records.filter(isRequest);
  const newCount = (list) => list.filter((m) => m.status === 'new').length || undefined;
  const visibleMessages = view === 'requests' ? requests : chats;
  const pendingProfiles = profiles.records.filter((p) => p.status === 'pending').length || undefined;

  const exportRequests = () => {
    const rows = [
      ['Received', 'Type', 'Event / wing', 'Project Title', 'Name', 'Roll No', 'College', 'Email', 'Teammates', 'Links', 'Attachments', 'Message', 'Status'],
    ];
    requests.forEach((m) =>
      rows.push([
        m.createdAt,
        m.topic,
        m.personName,
        m.projectTitle || '',
        m.senderName,
        m.rollNo,
        m.college || '',
        m.senderContact,
        m.teamMembers || '',
        (m.links || []).map((l) => `${l.label || l.url}: ${l.url}`).join(' | '),
        (m.attachments || []).map((a) => a.fileName).join(' | '),
        m.message,
        m.status,
      ])
    );
    downloadTextFile('cbit-iete-seat-and-join-requests.csv', toCsv(rows), 'text/csv;charset=utf-8');
  };

  const approve = (p) =>
    act(p.id, async () => {
      const data = await api('/api/admin?action=approve-profile', { method: 'POST', body: { id: p.id } });
      profiles.replace(data.record);
      applyServerChange(
        (content) => ({ ...content, directory: [data.person, ...content.directory.filter((x) => x.id !== data.person.id)] }),
        data.updatedAt
      );
      const { sent } = await api('/api/chat?action=admin-invite', { method: 'POST', body: { personId: data.person.id, how: 'email' } }).catch(() => ({}));
      return sent;
    }, (sent) => `${p.name} is now listed. ${sent ? 'They got an invitation to chat by email.' : 'Send them an invitation under Chats.'}`);

  const setProfile = (p, status) => {
    if (status === 'approved') return approve(p);
    if (p.status === 'approved' && !window.confirm(`Take ${p.name} off People? They disappear from Chat with a Student, and what you changed about them there is lost.`)) return undefined;
    return act(p.id, async () => {
      const { removed, updatedAt } = await sendStatus(profiles.run, [p.id], status);
      if (removed) applyServerChange((content) => ({ ...content, directory: content.directory.filter((x) => x.id !== removed) }), updatedAt);
    }, `${p.name}: ${PROFILE_STATUS.find(([id]) => id === status)[1]}.`);
  };

  const del = (store, rec) =>
    window.confirm('Delete this permanently?') &&
    act(rec.id, async () => {
      await store.run('delete', { id: rec.id });
      store.remove(rec.id);
    }, 'Deleted.');

  const line = (rec) => ({ open: openId === rec.id, busy: busyId === rec.id, onOpen: () => setOpenId(openId === rec.id ? '' : rec.id) });

  return (
    <>
      <PageHeader title="Inbox" text="Seat and join requests, and people asking to be listed on the Chat with a Student page.">
        <Button
          icon={RefreshCw}
          spin={messages.loading || profiles.loading}
          onClick={() => {
            messages.reload();
            profiles.reload();
          }}
        >
          Refresh
        </Button>
        {view === 'requests' && (
          <Button icon={Download} disabled={requests.length === 0} onClick={exportRequests}>Export CSV</Button>
        )}
      </PageHeader>
      <Tabs
        label="Inbox sections"
        value={view}
        onChange={(next) => { setView(next); setOpenId(''); }}
        items={[
          { id: 'requests', label: 'Seats & join requests', count: newCount(requests) },
          { id: 'profiles', label: 'Profile requests', count: pendingProfiles },
          // From before private chats
          ...(chats.length ? [{ id: 'messages', label: 'Older messages', count: newCount(chats) }] : []),
        ]}
      />

      {view !== 'profiles' &&
        (visibleMessages.length === 0 ? (
          <Empty loading={messages.loading} error={messages.error}>
            {view === 'requests' ? 'No seat or join requests yet.' : 'No messages yet.'}
          </Empty>
        ) : (
          <Arranged key={view} rows={visibleMessages} fields={MESSAGE_FIELDS} searchOf={messageWords} placeholder="Search by name, event, project or words in the message" usual="Newest first">
            {(rows) => (
              <PickList>
                {rows.map((m) => (
                  <MessageRow
                    key={m.id}
                    message={m}
                    {...line(m)}
                    onStatus={(to) => act(m.id, () => sendStatus(messages.run, [m.id], to))}
                    onDelete={() => del(messages, m)}
                  />
                ))}
              </PickList>
            )}
          </Arranged>
        ))}

      {view === 'profiles' &&
        (profiles.records.length === 0 ? (
          <Empty loading={profiles.loading} error={profiles.error}>No profile requests yet.</Empty>
        ) : (
          <Arranged rows={profiles.records} fields={PROFILE_FIELDS} placeholder="Search by name, group, batch or topic" usual="Newest first">
            {(rows) => (
              <PickList>
                {rows.map((p) => (
                  <ProfileRow
                    key={p.id}
                    profile={p}
                    {...line(p)}
                    onStatus={(to) => setProfile(p, to)}
                    onDelete={() => del(profiles, p)}
                    onChats={() => setPlace({ tab: 'chats' })}
                  />
                ))}
              </PickList>
            )}
          </Arranged>
        ))}
    </>
  );
}
