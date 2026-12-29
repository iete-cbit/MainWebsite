import React, { useEffect, useMemo, useState } from 'react';
import { Download, IdCard, RefreshCw, Undo2, Upload, UserPlus } from 'lucide-react';
import { downloadTextFile } from '../../utils/cmsExport';
import { Button, PageHeader, PickBar, PickList, Tabs } from './AdminUI';
import ApplicationRow from './ApplicationRow';
import { DeleteTicked } from './DeleteRecords';
import FormUpload from './FormUpload';
import { ListTools, NothingFound, useArrange } from './ListTools';
import { memberFields } from './memberFields';
import { AddMember, yearText } from './MemberParts';
import { StatusTicked } from './Status';
import { studentWords, toCsv } from './memberHelpers';
import { dueOfRow, some, toDelete, useMembers } from './useMembers';

/** The open list is kept in the address. */
const LISTS = [
  { id: 'all', label: 'All members', has: () => true },
  { id: 'pending', label: 'Card pending', has: (r) => !r.cardIssued },
  { id: 'issued', label: 'Card issued', has: (r) => r.cardIssued },
  { id: 'due', label: 'Extra to pay', has: (r) => Boolean(dueOfRow(r)), alert: true },
];

/** The students IETE HQ accepted, with their cards, certificates and HQ IDs. */
export function ActiveMembersAdmin({ place, setPlace, showToast }) {
  const store = useMembers({ showToast });
  const { rows, loading, error, reload, busyKey, picked, setPicked, setStatus, fresh } = store;
  const arrange = useArrange({ onFilter: () => setPicked(new Set()) });
  const [topCard, setTopCard] = useState(''); // '' | 'import' | 'add'
  const list = LISTS.find((l) => l.id === place.view) || LISTS[0];
  useEffect(() => {
    fresh();
  }, [list.id]);

  const members = useMemo(() => rows.filter((r) => r.active), [rows]);
  const tools = arrange({
    rows: members.filter(list.has).sort((a, b) => String(b.appliedAt || b.acceptedAt).localeCompare(String(a.appliedAt || a.acceptedAt))),
    fields: memberFields,
    searchOf: studentWords,
  });
  const visible = tools.rows;
  const ticked = visible.filter((r) => picked.has(r.id));
  // Only members with an application have an HQ card and another status
  const tickedApps = ticked.filter((r) => r.app);
  const busy = Boolean(busyKey);
  const cardOf = (issued) => {
    const ids = tickedApps.filter((r) => Boolean(r.cardIssued) !== issued).map((r) => r.id);
    return (
      <Button
        size="sm"
        variant={issued ? 'primary' : 'secondary'}
        icon={issued ? IdCard : Undo2}
        disabled={!ids.length || busy}
        onClick={() => store.bulk('bulk-card-issued', { ids, issued }, (res) => `Marked ID card ${issued ? 'issued' : 'pending'} for ${res.updated} member${res.updated === 1 ? '' : 's'}.`)}
      >
        {issued ? 'Mark card issued' : 'Card pending'} ({ids.length})
      </Button>
    );
  };

  const exportCsv = () => {
    const lines = [[
      'Application ID', 'IETE HQ ID', 'Activated On', 'Valid Until',
      'Name', 'Roll number', 'Email', 'Phone', 'Branch', 'Year', 'Plan', 'Card Issued', 'Source',
    ]];
    members.forEach((r) => {
      const c = r.customer;
      lines.push([
        r.id, r.ieteMemberId, r.acceptedAt, r.expiresAt,
        c.sscName || c.name, c.rollNo, c.email, c.phone, c.branch, yearText(r), r.planName,
        r.cardIssued ? 'yes' : 'no', r.active.source || 'hq_accepted',
      ]);
    });
    downloadTextFile('cbit-iete-active-members.csv', toCsv(lines), 'text/csv;charset=utf-8');
  };

  return (
    <>
      <PageHeader title="Active Members" text="Students IETE headquarters accepted. When a card arrives from HQ, tick the student and mark it issued.">
        <Button icon={RefreshCw} spin={loading} onClick={reload}>Refresh</Button>
        <Button icon={Download} onClick={exportCsv}>Export CSV</Button>
        <Button icon={Upload} aria-expanded={topCard === 'import'} onClick={() => setTopCard(topCard === 'import' ? '' : 'import')}>Import members</Button>
        <Button icon={UserPlus} aria-expanded={topCard === 'add'} onClick={() => setTopCard(topCard === 'add' ? '' : 'add')}>Add member</Button>
      </PageHeader>

      {topCard === 'import' && (
        <FormUpload kind="members" showToast={showToast} onClose={() => setTopCard('')} onDone={() => { setTopCard(''); reload(); }} />
      )}
      {topCard === 'add' && (
        <AddMember accepted busy={busyKey === 'add'} onSave={(form) => store.addMember(form, () => setTopCard(''))} onClose={() => setTopCard('')} />
      )}

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

      <Tabs
        label="Show members"
        value={list.id}
        onChange={(view) => view !== list.id && setPlace({ tab: 'active-members', ...(view !== 'all' && { view }) }, true)}
        items={LISTS.map((l) => ({ ...l, count: members.filter(l.has).length })).filter((l) => l.id !== 'due' || l.count || list.id === 'due')}
      />
      <ListTools tools={tools} placeholder="Search by name, roll number, email, phone or HQ ID" usual="Newest first" />

      {visible.length === 0 && tools.isArranged && !loading ? <NothingFound /> : visible.length === 0 ? (
        <div className="adm-list adm-empty">{loading ? 'Loading...' : members.length ? 'Nobody is in this list.' : 'No members yet. Accept students under Membership applications.'}</div>
      ) : (
        <PickList ids={visible.map((r) => r.id)} picked={picked} setPicked={setPicked}>
          {visible.map((row) => (
            <ApplicationRow key={row.id} active row={row} store={store} start={list.id === 'due' ? 'due' : 'card'} showToast={showToast} />
          ))}
        </PickList>
      )}
      {ticked.length > 0 && (
        <PickBar count={ticked.length} onClear={() => setPicked(new Set())}>
          {cardOf(true)}
          {cardOf(false)}
          <StatusTicked count={tickedApps.length} choices={some('applied', 'in_process', 'cancelled')} disabled={busy} onPick={(to) => setStatus(tickedApps, to)} />
          <DeleteTicked rows={ticked.map(toDelete)} onAsk={store.ask} disabled={busy} />
        </PickBar>
      )}
      {store.dialog}
    </>
  );
}
