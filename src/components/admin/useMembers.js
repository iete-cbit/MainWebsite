import { useMemo, useState } from 'react';
import { api } from '../../utils/api';
import { rollYear } from '../../utils/studyYear';
import { isPaid, useRecords } from './AdminRecords';
import { useDelete } from './DeleteRecords';
import { choicesFor, questionBefore, sendStatus } from './Status';
import { rupees } from './memberHelpers';

/** The memberships and everything an admin can do with them, for Membership applications and Active members. */

export const STATUS = [
  ['pending', 'Payment pending', 'wait'], ['applied', 'New', 'info'], ['in_process', 'In process', 'wait'],
  ['accepted', 'Accepted', 'ok'], ['rejected', 'Rejected', 'bad'], ['cancelled', 'Cancelled', 'bad'],
];
export const some = (...ids) => STATUS.filter(([id]) => ids.includes(id));
// The decision is about paid applications: an unpaid one becomes New first
export const statusesOf = (row) => choicesFor(row.app, row.isPaid ? STATUS : some('pending', 'applied', 'cancelled'));
export const STOPS = 'Their membership stops, and they leave EB recruitment and the Executive Board until you accept them again.';

/** What a student still has to pay after their year was corrected (api/_lib/dues.js). Their portal is locked until then. */
export const dueOfRow = (r) => (r.isPaid && r.hqStatus !== 'rejected' && (r.app || r.active).due) || null;

/** They changed to the roll number of a later year, which has a cheaper plan. */
export const isLaterYear = ({ customer, rollNoBefore }) => rollYear(rollNoBefore) > 0 && rollYear(customer?.rollNo) > rollYear(rollNoBefore);

export const toDelete = (row) => ({ id: row.id, name: row.customer.sscName || row.customer.name || row.id, pending: row.app?.status === 'pending' });
const deleteNote = (rows) =>
  `Everything about ${rows.length === 1 ? 'this membership' : 'these memberships'} is deleted: the application with its ID photos, the active membership, the recruitment form, the interview and all marks.`
  + `${rows.some((r) => r.pending) ? ' If a payment is still pending and gets paid later, it will not show up here.' : ''}`
  + ' Payments stay in Razorpay and are not refunded. If you upload the same sheet of form answers again, they come back.';

/** One row per student: their application, and their active membership once IETE HQ accepted it. */
function memberRows(apps, actives) {
  const map = new Map();
  for (const app of apps) {
    const paid = isPaid(app);
    map.set(app.id, {
      id: app.id,
      app,
      active: null,
      customer: app.customer || {},
      planName: app.planName || '',
      amount: Number(app.amount || 0),
      isPaid: paid,
      hqStatus: paid ? app.hqStatus || 'applied' : app.status,
      cardIssued: Boolean(app.cardIssued),
      ieteMemberId: app.ieteMemberId || '',
      appliedAt: app.appliedAt || app.paidAt || app.createdAt || '',
      acceptedAt: app.acceptedAt || '',
      expiresAt: app.expiresAt || '',
    });
  }
  for (const active of actives) {
    const id = active.applicationId || active.id;
    const row = map.get(id);
    map.set(id, {
      ...(row || { id, app: null, planName: active.planName || '', amount: Number(active.amount || 0), isPaid: true, appliedAt: active.appliedAt || active.createdAt || '' }),
      active,
      customer: { ...active.customer, ...row?.customer },
      hqStatus: 'accepted',
      cardIssued: Boolean(active.cardIssued ?? row?.cardIssued),
      ieteMemberId: active.ieteMemberId || row?.ieteMemberId || '',
      acceptedAt: active.acceptedAt || active.activatedAt || row?.acceptedAt || '',
      expiresAt: active.expiresAt || row?.expiresAt || '',
    });
  }
  return [...map.values()];
}

/**
 * rows    one per student who applied or is a member
 * picked  the ids of the ticked ones
 * panel   { id, kind }: the student who is open, and what is open there
 */
export function useMembers({ showToast }) {
  const appStore = useRecords('membership');
  const activeStore = useRecords('active_member');
  const [busyKey, setBusyKey] = useState(''); // the id of a student, 'bulk' or 'add'
  const [progress, setProgress] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const [panel, setPanel] = useState({ id: '', kind: '' });
  const rows = useMemo(() => memberRows(appStore.records || [], activeStore.records || []), [appStore.records, activeStore.records]);

  const reload = () => {
    appStore.reload();
    activeStore.reload();
  };
  const closePanel = () => setPanel({ id: '', kind: '' });
  /** Another list: nobody is ticked or open there. */
  const fresh = () => {
    setPicked(new Set());
    closePanel();
  };

  const runAction = async (key, fn, okMsg) => {
    setBusyKey(key);
    try {
      const out = await fn();
      const message = typeof okMsg === 'function' ? okMsg(out) : okMsg;
      if (message) showToast(message);
      return out ?? true;
    } catch (err) {
      showToast(err.message, 'error');
      return null;
    } finally {
      setBusyKey('');
    }
  };

  const update = (row, patch, okMsg) =>
    runAction(
      row.id,
      async () => {
        await appStore.run('update', { id: row.id, patch });
        activeStore.reload();
      },
      okMsg
    );

  const decide = (row, action, body, okMsg) =>
    runAction(
      row.id,
      async () => {
        const res = await api(`/api/admin?action=${action}`, { method: 'POST', body: { id: row.id, ...body } });
        appStore.replace(res.record);
        activeStore.reload();
        closePanel();
      },
      okMsg
    );

  /** Any status by hand, for one or many. Accept and Reject first ask for the dates or the reason. */
  const setStatus = (rows, to) => {
    if (to === 'accepted' || to === 'rejected') return setPanel({ id: rows[0].id, kind: to === 'accepted' ? 'accept' : 'reject' });
    const name = rows.length === 1 ? toDelete(rows[0]).name : `${rows.length} applications`;
    const words = STATUS.find(([id]) => id === to)[1];
    const members = rows.filter((r) => r.hqStatus === 'accepted').length;
    const stops = to === 'pending' || to === 'cancelled';
    const question = [
      questionBefore(rows.map((r) => r.app), stops ? to : 'paid', { name, ends: members > 0 && STOPS }),
      !stops && members > 0 && `Put ${rows.length === 1 ? name : `${members} member${members === 1 ? '' : 's'}`} back to ${words}? ${STOPS}`,
    ].filter(Boolean).join(' ');
    if (question && !window.confirm(question)) return undefined;
    return runAction(
      rows.length === 1 ? rows[0].id : 'bulk',
      async () => {
        try {
          await sendStatus(appStore.run, rows.map((r) => r.id), to);
        } finally {
          activeStore.reload();
          setPicked(new Set());
          closePanel();
        }
      },
      `${name}: ${words}.`
    );
  };

  const bulk = (action, body, okMsg) =>
    runAction(
      'bulk',
      async () => {
        const res = await api(`/api/admin?action=${action}`, { method: 'POST', body });
        reload();
        setPicked(new Set());
        return res;
      },
      okMsg
    );

  /** A few at a time, so the admin sees how far it is and one slow answer cannot lose the rest. */
  const decideMany = ({ action, did }, ids, options) =>
    runAction(
      'bulk',
      async () => {
        let updated = 0;
        try {
          for (let i = 0; i < ids.length; i += 25) {
            if (ids.length > 25) setProgress(`${i} of ${ids.length} done...`);
            updated += (await api(`/api/admin?action=${action}`, { method: 'POST', body: { ids: ids.slice(i, i + 25), ...options } })).updated;
          }
        } catch (err) {
          throw new Error(`${err.message} ${updated} of ${ids.length} were changed.`);
        } finally {
          setProgress('');
          setPicked(new Set());
          reload();
        }
        return updated;
      },
      (updated) => `${updated} membership${updated === 1 ? ' is' : 's are'} ${did}.${updated < ids.length ? ` ${ids.length - updated} could not be changed.` : ''}`
    );

  const del = useDelete({
    remove: (ids) => appStore.run('delete', { ids }),
    note: deleteNote,
    showToast,
    onDone: () => {
      setPicked(new Set());
      closePanel();
      reload();
    },
  });

  const deleteAadhaar = (row) => {
    const uploaded = row.app.source === 'google_form';
    if (!window.confirm(uploaded
      ? `Remove the Aadhaar number and photo links of ${row.customer.name || row.id} from the website? The photos themselves stay in the Google Drive of the form until you delete them there.`
      : `Permanently delete Aadhaar front & back photos from Google Drive for ${row.customer.name || row.id}? (The masked last 4 digits will be kept.)`)) return;
    runAction(
      row.id,
      async () => {
        const res = await api('/api/admin?action=delete-aadhaar', { method: 'POST', body: { id: row.id } });
        appStore.replace(res.record);
      },
      uploaded ? 'Aadhaar details removed from the website.' : 'Aadhaar photos deleted from Google Drive.'
    );
  };

  const settleDue = (row, how) => {
    const { amount, planName } = dueOfRow(row);
    const name = toDelete(row).name;
    if (!window.confirm(how === 'paid'
      ? `Did you get the ${rupees(amount)} from ${name}? Their membership changes to ${planName} and their student portal opens.`
      : `Let ${name} off the ${rupees(amount)}? They keep the plan they paid for and their student portal opens.`)) return;
    runAction(
      row.id,
      async () => detailsSaved((await api('/api/admin?action=settle-due', { method: 'POST', body: { id: row.id, how } })).record),
      how === 'paid' ? `${name} has paid everything.` : `${name} need not pay more.`
    );
  };

  const detailsSaved = (record) => {
    if (record.kind === 'membership') appStore.replace(record);
    activeStore.reload();
    closePanel();
  };

  const addMember = (form, onAdded) =>
    runAction(
      'add',
      async () => {
        const send = (more) => api('/api/admin?action=add-member', { method: 'POST', body: { ...form, ...more } });
        let data = await send();
        if (data.ask) {
          if (!window.confirm(data.ask)) return 'cancelled';
          data = await send({ anyway: true });
        }
        appStore.add(data.record);
        if (form.hqStatus === 'accepted') activeStore.reload();
        onAdded();
      },
      (out) => out !== 'cancelled' && (form.hqStatus === 'accepted' ? `${form.name} added as an accepted member.` : `${form.name} added.`)
    );

  return {
    rows,
    loading: appStore.loading || activeStore.loading,
    error: appStore.error || activeStore.error,
    reload,
    busyKey,
    progress,
    picked,
    setPicked,
    panel,
    setPanel,
    closePanel,
    fresh,
    update,
    decide,
    setStatus,
    bulk,
    decideMany,
    recheck: (row) => runAction(row.id, () => appStore.run('recheck', { id: row.id }), (o) => o?.message || 'Status updated from Razorpay.').then(reload),
    ask: del.ask,
    dialog: del.dialog,
    deleteAadhaar,
    settleDue,
    detailsSaved,
    addMember,
  };
}
