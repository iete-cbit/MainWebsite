import React, { useState } from 'react';
import { api } from '../../utils/api';
import { byStudent, differences, membershipDetails, rollOf, sharedRolls } from '../../utils/duplicates';
import CompareCard from './CompareCard';
import EditDetails from './EditDetails';
import { fmtShortDate, rupees } from './memberHelpers';

const recordOf = (row) => row.app || row.active;
const detailsOf = (row) => membershipDetails(recordOf(row));
const nameOf = (row) => detailsOf(row).name || row.id;

/** Counts now: paid, not rejected, and not ended. A student has one of these at most. */
export const isLiveRow = (row) =>
  row.isPaid && row.hqStatus !== 'rejected' && !(row.hqStatus === 'accepted' && row.expiresAt && new Date(row.expiresAt) <= new Date());

/** An admin said that these two are different students. */
const knows = (a, b) => (recordOf(a).notSameAs || []).some((id) => id === b.id || id === recordOf(b).id);

/**
 * rows: one per membership, as in the lists. Returns
 *   twice   students who are here more than once: [{ items, likely, why }], the best record first
 *   shared  different students with one roll number: [[row, row], …]
 */
export function findDuplicates(rows) {
  const groups = byStudent(rows.filter(isLiveRow), detailsOf, (a, b) => knows(a, b) || knows(b, a));
  const rank = (row) => ['accepted', 'in_process', 'applied'].indexOf(row.hqStatus) + (row.app ? 0 : 0.5);
  return {
    twice: groups.filter((g) => g.items.length > 1).map((g) => ({ ...g, items: [...g.items].sort((a, b) => rank(a) - rank(b)) })),
    shared: sharedRolls(groups, detailsOf),
  };
}

const STATUS = { accepted: 'Accepted', in_process: 'In process', applied: 'New' };
const personOf = (row, title, button) => ({ id: row.id, title, sub: `${STATUS[row.hqStatus] || row.hqStatus}, applied ${fmtShortDate(row.appliedAt)}`, button });
const paid = (row) => (row.amount > 0 ? `${rupees(row.amount)} on ${fmtShortDate(recordOf(row).paidAt || row.appliedAt)}` : 'No amount');

/** Different students with one roll number: somebody's is wrong, and only an admin can find out whose. */
function SharedRoll({ rows, note, showToast, onChanged, onBack }) {
  const [editing, setEditing] = useState('');
  const row = rows.find((r) => r.id === editing);
  return (
    <CompareCard
      name={`Roll number ${detailsOf(rows[0]).rollNo}`}
      text={note}
      people={rows.map((r) => personOf(r, nameOf(r), 'Edit details'))}
      fields={differences(rows.map(detailsOf)).filter((f) => f.key !== 'name')}
      onChoose={(id) => setEditing(editing === id ? '' : id)}
      other={onBack && { label: 'Back', onClick: onBack }}
    >
      {row && (
        <div className="adm-panel">
          <h3>Edit details: {nameOf(row)}</h3>
          <EditDetails key={row.id} id={row.id} details={detailsOf(row)} full showToast={showToast} onSaved={() => { setEditing(''); onChanged(); }} onCancel={() => setEditing('')} />
        </div>
      )}
    </CompareCard>
  );
}

/** Two or more records of one student: the admin chooses the one that stays. */
function Twice({ group, showToast, onChanged }) {
  const { items, likely, why } = group;
  const [busy, setBusy] = useState(false);
  const [areTwo, setAreTwo] = useState(false);
  const run = async (action, body, done) => {
    setBusy(true);
    try {
      const out = await api(`/api/admin?action=${action}`, { method: 'POST', body });
      showToast(done(out), out.filesLeft ? 'error' : 'ok');
      onChanged();
    } catch (err) {
      showToast(err.message, 'error');
    }
    setBusy(false);
  };

  if (areTwo) {
    return <SharedRoll rows={items} note="Two students cannot have one roll number. Correct the wrong one." showToast={showToast} onChanged={onChanged} onBack={() => setAreTwo(false)} />;
  }

  const name = nameOf(items[0]);
  const keep = (id) => {
    const others = items.filter((r) => r.id !== id).map((r) => r.id);
    if (!window.confirm(`Keep ${id} for ${name}? It gets everything it does not have yet from ${others.join(' and ')}: details, photos, emails, IETE HQ's answer and a note about the payment. Then ${others.join(' and ')} is deleted. This cannot be undone.`)) return;
    run('merge-members', { keep: id, remove: others }, ({ filesLeft }) =>
      `${name} is here once now.${filesLeft ? ` ${filesLeft === 1 ? '1 file is' : `${filesLeft} files are`} still in Google Drive. Please delete them there.` : ''}`);
  };
  const payments = items.filter((r) => r.amount > 0 && recordOf(r).paymentMode !== 'simulator').length;
  // Two students cannot have one roll number, so then somebody's is wrong
  const rolls = items.map((r) => rollOf(detailsOf(r).rollNo)).filter(Boolean);
  const isOneRoll = new Set(rolls).size < rolls.length;
  return (
    <CompareCard
      name={name}
      rollNo={detailsOf(items[0]).rollNo}
      text={[
        likely ? `These records have ${why}. Is it one student?` : `This student is here ${items.length} times.`,
        payments > 1 && 'There is more than one payment, so they may have paid twice.',
      ].filter(Boolean).join(' ')}
      people={items.map((r) => personOf(r, r.id, 'Keep this one'))}
      fields={[{ key: 'paid', label: 'Paid', values: items.map(paid) }, ...differences(items.map(detailsOf))]}
      onChoose={keep}
      other={{
        label: `No, these are ${items.length === 2 ? 'two' : 'different'} students`,
        onClick: () => (isOneRoll
          ? setAreTwo(true)
          : run('keep-apart', { ids: items.map((r) => r.id) }, () => `${name}: kept as different students.`)),
      }}
      disabled={busy}
    />
  );
}

/** The Duplicates tab of Membership applications. `found` comes from findDuplicates. */
export default function Duplicates({ found, loading, showToast, onChanged }) {
  const { twice, shared } = found;
  if (!twice.length && !shared.length) {
    return <div className="adm-list adm-empty">{loading ? 'Loading...' : 'No duplicates. When two records look like the same student, they are shown here side by side.'}</div>;
  }
  return (
    <div className="adm-card">
      <div>
        <h3 className="adm-compares-title">Students who are here more than once</h3>
        <p className="adm-head-text">Choose the record that stays. It takes over what only the other one has, and the other one is deleted. Only what differs is shown.</p>
      </div>
      {twice.map((g) => <Twice key={g.items.map((r) => r.id).join()} group={g} showToast={showToast} onChanged={onChanged} />)}
      {shared.map((rows) => (
        <SharedRoll
          key={rows.map((r) => r.id).join()}
          rows={rows}
          note="Different students have this roll number, so one of them is wrong. Find out whose, and correct it."
          showToast={showToast}
          onChanged={onChanged}
        />
      ))}
    </div>
  );
}

/** Roll numbers of everyone with a live membership: an unpaid try of theirs can be deleted. */
export const liveRolls = (rows) => new Set(rows.filter(isLiveRow).map((r) => rollOf(r.customer.rollNo)).filter(Boolean));
