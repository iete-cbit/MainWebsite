import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  CalendarClock,
  CalendarX2,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  EyeOff,
  RefreshCw,
  Send,
  Settings2,
  Trophy,
  Upload,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../utils/api';
import { downloadTextFile } from '../../utils/cmsExport';
import { CARDS, marksOf, openScorecards, scorecards, votesFor, waitClosesAt } from '../../utils/interviewPanel';
import { isAhead } from '../../utils/interviewPlan';
import { Badge, Button, Field, FormActions, PageHeader, PickBar, PickList, Steps, Tabs, Task } from './AdminUI';
import CandidateRow from './CandidateRow';
import { DeleteTicked, useDelete } from './DeleteRecords';
import FormUpload from './FormUpload';
import { PanelCard } from './InterviewPanel';
import InterviewRoomCard, { useInterviewRoom } from './InterviewRoomCard';
import AutoTimes from './AutoTimes';
import { AutoSchedule } from './InterviewSchedule';
import RearrangeTimes from './RearrangeTimes';
import RoundSettings from './RecruitmentSettings';
import { StatusTicked } from './Status';
import { ListTools, NothingFound, useArrange } from './ListTools';
import { candidateFields } from './listFields';
import { fmtSlot, isTold, studentWords, toCsv } from './memberHelpers';

const IV_STATUS = {
  scheduled: ['Scheduled', 'info'],
  waiting: ['Waiting', 'wait'],
  in_progress: ['In Progress', 'ok'],
  done: ['Completed', 'ok'],
  no_show: ['Did not join', 'bad'],
  skipped: ['Skipped'],
};
const choice = (id) => [id, ...IV_STATUS[id]];
// What the admin can choose. Waiting and In Progress only happen in the interview room.
const NO_TIME = ['', 'No time yet'];
const IV_CHOICES = [NO_TIME, ...['scheduled', 'done', 'no_show', 'skipped'].map(choice)];
const EB_CHOICES = [['', 'Not decided'], ['selected', 'Selected', 'ok'], ['not_selected', 'Not selected', 'bad']];
/** Those for someone whose interview stands at `status` now. */
const ivChoices = (status) => (status === 'waiting'
  ? IV_CHOICES.map((c) => (c[0] === 'scheduled' ? choice('waiting') : c))
  : status === 'in_progress' ? [choice('in_progress'), ...IV_CHOICES] : IV_CHOICES);
// Those who are still to come first, in the order of what happens next
const STILL_OPEN = ['in_progress', 'waiting', 'scheduled'];

function AddEbMember({ positions, runIv, busy, onClose }) {
  const [form, setForm] = useState({ name: '', rollNo: '', email: '', ebRole: '' });
  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });
  const save = async (e) => {
    e.preventDefault();
    if (await runIv('add-eb', 'add-eb', form, `${form.name} added to the Executive Board.`)) onClose();
  };
  return (
    <form onSubmit={save} className="adm-card adm-card--edit">
      <div className="adm-card-head">
        <h3>Add an Executive Board member by hand</h3>
        <Button size="icon" icon={X} aria-label="Close" title="Close" onClick={onClose} />
      </div>
      <p className="adm-muted">
        For existing office bearers who didn&apos;t apply through this site. They are not candidates and have no interview, but they take one of the seats. They must sign in with this email to buy from the IETE Vault.
      </p>
      <div className="adm-fields">
        <Field label="Name" required {...set('name')} />
        <Field label="Roll number" {...set('rollNo')} />
        <Field label="Login email" type="email" required {...set('email')} />
        <Field label="Position" options={[['', 'Not chosen'], ...positions]} allowCustom customLabel="Type another…" customPlaceholder="e.g. Chairperson, Treasurer" {...set('ebRole')} />
      </div>
      <FormActions onCancel={onClose}>
        <Button type="submit" variant="primary" disabled={busy === 'add-eb'}>Add to EB</Button>
      </FormActions>
    </form>
  );
}

/* ---------------------------------------------------------------- the four steps */

const toDelete = (row) => ({ id: row.candidateId, name: row.customer?.name || row.candidateId, isCandidate: Boolean(row.recruitment) });
const deleteNote = (rows) =>
  [
    rows.some((r) => r.isCandidate) && 'The recruitment form, the interview time and all marks of this round are deleted. The membership stays, and the student can send the form again. If you upload the same sheet of form answers again, they come back.',
    rows.some((r) => !r.isCandidate) && 'Whoever has no recruitment form only leaves the Executive Board.',
  ].filter(Boolean).join(' ');

/**
 * EB recruitment: accepted second-year members who sent the recruitment form, from reading the forms to
 * publishing the Executive Board, in four steps. Each step shows only what belongs to it, and the one
 * that is open is kept in the address. The server decides who is a candidate.
 */
export function RecruitmentAdmin({ place, setPlace, showToast }) {
  const step = ['times', 'interviews', 'board'].includes(place.view) ? place.view : 'forms';
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [timesView, setTimesView] = useState(''); // step 2: need | have, or '' for whichever has something to do
  const [again, setAgain] = useState(false); // step 2: the ticked ones, who have a time, get another
  const [ebSub, setEbSub] = useState('ranking'); // step 4: ranking | selected
  const arrange = useArrange({ onFilter: () => fresh() });
  const [picked, setPicked] = useState(() => new Set());
  const [panel, setPanel] = useState({ id: '', part: '' }); // who is open
  const [extra, setExtra] = useState(''); // '' | 'settings' | 'upload' | 'add-eb'
  const [seatsDraft, setSeatsDraft] = useState(25);
  const [mailing, setMailing] = useState(''); // how far the emails are
  const [rearranging, setRearranging] = useState(false);
  const planner = useRef(null);

  const show = (data) => {
    setBoard(data);
    setSeatsDraft(data.settings.ebSeats);
  };
  const load = useCallback(async () => {
    setLoading(true);
    try {
      show(await api('/api/admin?action=interviews'));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  // Step 4 does not need to know, and a new board would undo a number of seats that is being typed
  const room = useInterviewRoom(Boolean(board) && step !== 'board', load, board);

  const closePanel = () => setPanel({ id: '', part: '' });
  useEffect(() => {
    if (!picked.size) setAgain(false);
  }, [picked]);
  /** Another list: nobody is ticked or open there. */
  const fresh = () => {
    setPicked(new Set());
    setAgain(false);
    closePanel();
  };
  /** Brings the card with the plan into sight, also when it only opens now. */
  const showPlanner = () => setTimeout(() => planner.current?.scrollIntoView({ behavior: 'smooth' }));
  const goTo = (next) => next !== step && setPlace({ tab: 'recruitment', ...(next !== 'forms' && { view: next }) }, true);
  // Also with Back and Forward in the browser
  useEffect(() => {
    fresh();
    setExtra('');
    setRearranging(false);
  }, [step]);

  const runIv = async (key, job, body, okMsg) => {
    setBusyKey(key);
    try {
      const data = await api(`/api/admin?action=interview-${job}`, { method: 'POST', body });
      show(data);
      if (okMsg) showToast(typeof okMsg === 'function' ? okMsg(data) : okMsg);
      return data;
    } catch (err) {
      showToast(err.message, 'error');
      return null;
    } finally {
      setBusyKey('');
    }
  };
  const update = (row, patch, okMsg) => runIv(row.id, 'update', { id: row.candidateId, patch }, okMsg);
  const del = useDelete({
    remove: (ids) => api('/api/admin?action=interview-delete', { method: 'POST', body: { ids } }),
    note: deleteNote,
    showToast,
    onDone: () => {
      fresh();
      load();
    },
  });

  /** Emails these students their time, a few at a time, so the admin sees how far it is. */
  const emailTimes = async (ids) => {
    const failed = [];
    let sent = 0;
    for (let i = 0; i < ids.length; i += 20) {
      setMailing(`Emailing interview times: ${i} of ${ids.length} done. Keep this page open.`);
      const out = await runIv('notify', 'notify', { ids: ids.slice(i, i + 20) });
      if (!out) {
        setMailing('');
        return; // the reason is on screen
      }
      sent += out.sent;
      failed.push(...out.failed);
    }
    setMailing('');
    if (failed.length) showToast(`Emailed ${sent} of ${ids.length}. Not sent: ${failed.join(', ')}. You can try again in step 2.`, 'error');
    else showToast(`Interview time emailed to ${sent} student${sent === 1 ? '' : 's'}.`);
  };
  const askToEmail = (rows) =>
    window.confirm(`Email ${rows.length === 1 ? '1 student' : `${rows.length} students`} their interview time?`) && emailTimes(rows.map((r) => r.candidateId));

  const schedule = async (plan, email) => {
    const n = plan.ids.length;
    if (!(await runIv('schedule', 'schedule', plan, `${n} interview${n === 1 ? '' : 's'} scheduled.`))) return;
    fresh();
    setTimesView('have');
    if (email) await emailTimes(plan.ids);
  };

  const openRearranging = () => {
    setAgain(false);
    closePanel();
    setRearranging(true);
  };
  const rearrange = async (times, { email, notEarlier }) => {
    const n = times.length;
    const data = await runIv('rearrange', 'rearrange', { times, notEarlier }, `${n === 1 ? '1 new time' : `${n} new times`} saved.`);
    if (!data) return;
    setPicked(new Set());
    setRearranging(false);
    const ids = new Set(times.map((t) => t.id));
    const toTell = data.candidates.filter((r) => ids.has(r.candidateId) && !isTold(r) && isAhead(r, data.settings.minutes));
    if (email && toTell.length) await emailTimes(toTell.map((r) => r.candidateId));
  };

  const settings = board?.settings;
  const published = Boolean(settings?.resultsPublished);
  const formOpen = settings?.recruitment.open !== false;
  const canEmail = Boolean(board?.email);
  const cardCount = scorecards(board?.panel || []).length;

  /* ---------------- Who is in which list */
  const everyone = useMemo(() => board?.candidates || [], [board]);
  const candidates = useMemo(() => everyone.filter((r) => r.recruitment), [everyone]);
  const needTime = candidates.filter((r) => !r.slotAt && !r.status);
  const interviews = candidates.filter((r) => r.slotAt || r.status);
  // Waiting and in progress are what happens right now in the interview room, not something that is saved
  const statusOf = (r) => {
    if (room?.active?.interviewId === r.id) return 'in_progress';
    return r.status === 'scheduled' && room?.queue.some((q) => q.interviewId === r.id && q.here) ? 'waiting' : r.status;
  };
  const haveTime = interviews.filter((r) => STILL_OPEN.includes(statusOf(r)));
  const isScheduled = (r) => Boolean(r.slotAt) && STILL_OPEN.includes(statusOf(r));
  const saveStatus = async (rows, body, okMsg) => {
    if (!(await runIv(rows.length === 1 ? rows[0].id : 'bulk', 'status', { ids: rows.map((r) => r.candidateId), ...body }, okMsg))) return;
    setPicked(new Set());
    if (body.status === '' && rows.length === haveTime.length) setTimesView(''); // nobody is left in that list
  };
  /** Any status of the interview by hand, for one or many. Whoever is in the interview room then leaves it. */
  const setStatus = (rows, to) => {
    const one = rows.length === 1 && rows[0];
    const name = one ? one.customer?.name : `${rows.length} candidates`;
    const inside = rows.find((r) => statusOf(r) === 'in_progress');
    if (to === 'scheduled' && one && !inside && !(one.slotAt && Date.now() < waitClosesAt(one.slotAt, one.minutes || settings.minutes))) {
      setPanel({ id: one.id, part: 'time' });
      showToast(`Set a new time below, and ${name} is Scheduled.`);
      return;
    }
    const unschedules = to === '' && rows.every(isScheduled);
    const told = to === '' ? rows.filter(isTold).length : 0;
    const open = to === 'done' ? rows.filter((r) => openScorecards(board.panel || [], r.evaluations).length).length : 0;
    const question = [
      inside && `${inside.customer?.name} is in the interview room now and leaves the call.`,
      to === '' && rows.some((r) => r.slotAt) && `${one ? 'The interview time is' : 'Their interview times are'} taken away.${told ? ` ${one ? 'They were' : `${told} of them were`} told the old time by email, and get a new email when you set another time.` : ''}`,
      open > 0 && (one ? 'Not every scorecard is saved. Afterwards only you can add marks, under Scorecards.' : `${open} of them do not have every scorecard yet. Afterwards only you can add marks, under Scorecards.`),
    ].filter(Boolean).join(' ');
    const words = IV_CHOICES.find(([id]) => id === to)[1];
    if (question && !window.confirm(`${unschedules ? `Unschedule ${name}?` : `Change ${name} to "${words}"?`} ${question}`)) return;
    saveStatus(rows, { status: to }, unschedules ? `${name} unscheduled.` : `${name}: ${words}.`);
  };
  const setBoardStatus = (rows, to) => {
    const name = rows.length === 1 ? rows[0].customer?.name : `${rows.length} people`;
    const leaving = to === 'selected' ? 0 : rows.filter((r) => r.ebStatus === 'selected').length;
    if (leaving && !window.confirm(`Take ${rows.length === 1 ? name : `${leaving} of them`} off the Executive Board?`)) return;
    saveStatus(rows, { ebStatus: to }, `${name}: ${EB_CHOICES.find(([id]) => id === to)[1]}.`);
  };
  const ranked = candidates.filter((r) => r.rank).sort((a, b) => a.rank - b.rank);
  // Also members added by hand, who are not candidates and come first
  const onBoard = everyone.filter((r) => r.ebStatus === 'selected').sort((a, b) => (a.rank || 0) - (b.rank || 0));
  const ahead = (r) => isAhead(r, settings.minutes);
  const notTold = interviews.filter((r) => ahead(r) && !isTold(r));
  const toTell = canEmail ? notTold.length : 0;

  const bySlot = (a, b) => String(a.slotAt || '9').localeCompare(String(b.slotAt || '9'));
  const byForm = (a, b) => String(b.recruitment?.submittedAt || '').localeCompare(String(a.recruitment?.submittedAt || ''));
  const byNext = (a, b) => {
    const [x, y] = [a, b].map((r) => (STILL_OPEN.indexOf(statusOf(r)) + 1 || 4));
    return x - y || (x === 4 ? bySlot(b, a) : bySlot(a, b));
  };
  const times = timesView || (needTime.length || !haveTime.length ? 'need' : 'have');
  const list = {
    forms: () => [...candidates].sort(byForm),
    times: () => (times === 'need' ? [...needTime].sort(byForm).reverse() : [...haveTime].sort(bySlot)),
    interviews: () => [...interviews].sort(byNext),
    board: () => (ebSub === 'ranking' ? ranked : onBoard),
  }[step]();
  // Every step has its own order and filters
  const tools = arrange({
    id: step,
    rows: list,
    fields: candidateFields(list, { statusOf, statuses: Object.entries(IV_STATUS).map(([id, [words]]) => [id, words]), noTime: NO_TIME[1], boardStatuses: EB_CHOICES }),
    searchOf: studentWords,
  });
  const visible = tools.rows;
  const ranking = step === 'board' && ebSub === 'ranking';
  const needing = step === 'times' && times === 'need';
  const ticked = visible.filter((r) => picked.has(r.id));
  // Always in the order of their forms, however the list is sorted
  const toPlan = [...(needing ? (ticked.length ? ticked : visible) : again ? ticked : [])].sort(byForm).reverse();
  const timed = ticked.filter(isScheduled);
  const showsTimes = (step === 'times' && !needing) || (step === 'interviews' && ['', 'scheduled'].includes(arrange.filter('status', step)));

  const unfinished = ranked.filter((r) => openScorecards(board?.panel || [], r.evaluations).length > 0).length;
  const toFill = onBoard.filter((r) => r.evaluations?.length && !(r.team && r.ebRole)).length;
  const seats = settings?.ebSeats || 25;
  const seatN = Math.max(1, Number(seatsDraft) || seats);
  // Board members without a score, such as those added by hand, keep their seat
  const kept = onBoard.filter((r) => !r.rank).length;
  const topN = Math.min(ranked.length, Math.max(0, seatN - kept));
  const hasTie = topN > 0 && ranked.length > topN && ranked[topN - 1].score === ranked[topN].score;
  const perTeam = [...(board?.teams || []).map((t) => [t, onBoard.filter((r) => r.team === t).length]), ['No team yet', onBoard.filter((r) => !r.team).length]];
  const finished = interviews.filter((r) => r.status === 'done').length;

  const exportCsv = () => {
    // Every question anybody answered, and every team's questions: the form as it is now, and any older one
    const asked = [...new Map(candidates.flatMap((r) => r.recruitment.answers).map((a) => [a.id, a.label])).entries()];
    // A head's marks are on the questions of their team, or on the general ones, which come after those
    const sheets = CARDS.map((t) => {
      const used = everyone.flatMap((x) => (x.evaluations || []).filter((e) => e.forTeam === t.id).flatMap((e) => e.form));
      const own = settings?.forms[t.id] || [];
      return { ...t, questions: [...new Map([...own, ...used, ...own].map((q) => [q.id, q])).values()] };
    });
    const rows = [[
      'Name', 'Roll No', 'Email', 'Phone', 'Year', 'Branch', 'Section', 'Membership ID', 'Plan',
      'Recruitment form sent', ...asked.map(([, label]) => label),
      'Interview ID', 'Interview Time (IST)', 'Interview Status', 'Score /100', 'Rank', 'Executive Board', 'Final position',
      'Final team', 'Teams recommended', 'Positions recommended', 'Scorecards saved', ...sheets.flatMap((t) => [
        `${t.name}: saved by`, ...t.questions.map((q) => `${t.name}: ${q.label} /${q.max}`), `${t.name}: total`, `${t.name}: best team`, `${t.name}: position`, `${t.name}: comments`,
      ]),
    ]];
    const suggested = (field, r) => votesFor(field, r.evaluations).map((v) => `${v.choice}: ${v.votes}`).join('; ');
    [...candidates, ...onBoard.filter((r) => !r.recruitment)].forEach((r) => {
      const c = r.customer || {};
      const answers = r.recruitment?.answers || [];
      rows.push([
        c.name, c.rollNo, c.email, c.phone, c.year, c.branch, c.section, r.member?.id, r.planName,
        fmtSlot(r.recruitment?.submittedAt), ...asked.map(([id]) => answers.find((a) => a.id === id)?.value),
        r.recruitment ? r.id : '', r.recruitment ? fmtSlot(r.slotAt) : '', r.recruitment ? IV_STATUS[statusOf(r)]?.[0] || NO_TIME[1] : r.source === 'manual' ? 'Added by hand' : 'Chosen without a form', r.score, r.rank,
        r.ebStatus === 'selected' ? 'yes' : r.ebStatus === 'not_selected' ? 'no' : '', r.ebRole,
        r.team, suggested('team', r), suggested('position', r), r.evaluations?.length || '',
        ...sheets.flatMap((t) => {
          const e = (r.evaluations || []).filter((x) => x.forTeam === t.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
          return [e && `${e.by}${e.isGeneral ? ' (general scorecard)' : ''}${e.isFill ? ' (for the head)' : ''}${e.byAdmin ? ' (changed by the admin)' : ''}`, ...t.questions.map((q) => e?.marks[q.id]), e ? marksOf(e.form, e.marks) : '', e?.team, e?.position, e?.comment];
        }),
      ]);
    });
    downloadTextFile(`cbit-iete-eb-recruitment-${settings?.round || 'all'}.csv`, toCsv(rows), 'text/csv;charset=utf-8');
  };

  const emptyText = () => {
    if (loading) return 'Loading...';
    if (step === 'forms') return 'No candidates yet. Accepted second-year members appear here after they send the recruitment form.';
    if (needing) return 'Nobody is waiting for an interview time.';
    if (step === 'times') return 'Nobody has an interview time yet.';
    if (ranking) return 'Nobody has a score yet. The ranking fills up as the panel saves its scorecards.';
    if (step === 'board') return 'Nobody is on the Executive Board yet.';
    return 'No interviews yet. Set the times in step 2.';
  };

  if (rearranging && board) {
    return (
      <RearrangeTimes
        rows={candidates}
        inRoom={room?.active?.interviewId}
        ticked={picked}
        settings={settings}
        canEmail={canEmail}
        busy={Boolean(busyKey)}
        onSave={rearrange}
        onClose={() => setRearranging(false)}
      />
    );
  }

  return (
    <>
      <PageHeader title="EB Recruitment" text={`${settings ? `Round ${settings.round}. ` : ''}Go through steps 1 to 4.`}>
        <Button icon={RefreshCw} spin={loading} onClick={load}>Refresh</Button>
        <Button icon={Download} disabled={!board} onClick={exportCsv}>Export CSV</Button>
        <Button icon={Settings2} disabled={!board} aria-expanded={extra === 'settings'} onClick={() => setExtra(extra === 'settings' ? '' : 'settings')}>Settings</Button>
      </PageHeader>

      {extra === 'settings' && settings && (
        <RoundSettings key={JSON.stringify(settings)} settings={settings} runIv={runIv} busy={busyKey} onClose={() => setExtra('')} />
      )}

      <Steps
        items={[
          { id: 'forms', label: 'Applications', note: candidates.length === 1 ? '1 student' : `${candidates.length} students` },
          {
            id: 'times',
            label: 'Interview times',
            alert: needTime.length > 0 || toTell > 0,
            note: needTime.length ? `${needTime.length} need a time` : toTell ? `${toTell} not told yet` : haveTime.length ? `${haveTime.length} have a time` : 'Nobody needs one',
          },
          { id: 'interviews', label: 'Interviews', note: interviews.length ? `${haveTime.length} to come, ${finished} done` : 'None yet' },
          { id: 'board', label: 'Executive Board', note: published ? 'Published' : `${onBoard.length} of ${seats} seats taken` },
        ]}
        value={step}
        onChange={goTo}
      />

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
      {mailing && <p className="adm-panel text-sm" role="status">{mailing}</p>}

      {step === 'forms' && settings && (
        <div className="adm-card">
          <Task
            title="Recruitment form"
            badge={formOpen ? <Badge tone="ok" icon={CheckCircle2}>Open</Badge> : <Badge tone="bad" icon={XCircle}>Closed</Badge>}
            text={formOpen ? 'Accepted second-year members see it on their dashboard. Whoever sends it appears below.' : 'Nobody can send the form now.'}
          >
            <Button icon={Upload} aria-expanded={extra === 'upload'} onClick={() => setExtra(extra === 'upload' ? '' : 'upload')}>Upload form answers</Button>
            <Button
              variant={formOpen ? 'danger' : 'success'}
              icon={formOpen ? XCircle : CheckCircle2}
              disabled={busyKey === 'form-open'}
              onClick={() => runIv('form-open', 'settings', { settings: { recruitment: { open: !formOpen } } }, formOpen ? 'Recruitment form closed.' : 'Recruitment form open.')}
            >
              {formOpen ? 'Close form' : 'Open form'}
            </Button>
          </Task>
          {board.waiting?.length > 0 && (
            <p className="adm-muted">
              {board.waiting.length === 1 ? '1 more form waits' : `${board.waiting.length} more forms wait`} for the membership to be accepted: {board.waiting.join(', ')}.
            </p>
          )}
        </div>
      )}
      {step === 'forms' && extra === 'upload' && (
        <FormUpload kind="recruitment" showToast={showToast} onClose={() => setExtra('')} onDone={() => { setExtra(''); load(); }} />
      )}

      {step === 'times' && (
        <div className="adm-hub-subfilters">
          <Tabs
            items={[
              { id: 'need', label: 'Need a time', count: needTime.length },
              { id: 'have', label: 'Have a time', count: haveTime.length },
            ]}
            value={times}
            onChange={(v) => { setTimesView(v); fresh(); }}
            label="Interview times"
          />
          <Button variant={needing && needTime.length ? 'secondary' : 'primary'} icon={ArrowUpDown} disabled={!candidates.length || Boolean(busyKey)} onClick={openRearranging}>Rearrange times</Button>
        </div>
      )}
      {toPlan.length > 0 && (
        <div ref={planner} className="adm-scroll-here">
          <AutoSchedule
            key={JSON.stringify([settings.minutes, settings.gap, settings.dayStart, settings.dayEnd, settings.offDays, settings.byTeam, settings.teamTimes])}
            settings={settings}
            chosen={toPlan}
            ticked={ticked.length > 0}
            scheduled={interviews}
            canEmail={canEmail}
            busy={Boolean(busyKey)}
            onSchedule={schedule}
          />
        </div>
      )}
      {step === 'times' && !needing && settings && (
        <div className="adm-card">
          <AutoTimes settings={settings} times={room?.times} canEmail={canEmail} busy={Boolean(busyKey)} runIv={runIv} />
          {toTell > 0 && <Task title={notTold.length === 1 ? '1 student does not know their time yet' : `${notTold.length} students do not know their time yet`} text={`They see it on their dashboard, but got no email about it.${settings.autoTimes ? ' Without one nobody is moved to an earlier time.' : ''}`}>
            <Button variant="primary" icon={Send} disabled={Boolean(busyKey)} onClick={() => askToEmail(notTold)}>Email times ({notTold.length})</Button>
          </Task>}
        </div>
      )}

      {step === 'interviews' && board && <InterviewRoomCard room={room} panel={board.panel || []} busy={busyKey} runIv={runIv} showToast={showToast} />}
      {step === 'interviews' && board && <PanelCard board={board} showToast={showToast} setPlace={setPlace} />}

      {step === 'board' && settings && (
        <div className="adm-card">
          <Task
            title="Choose who gets a seat"
            text={(
              <>
                <strong>{onBoard.length} of {seats} seats taken.</strong>{' '}
                {onBoard.length > 0 && `${perTeam.filter(([, n]) => n).map(([name, n]) => `${name} ${n}`).join(', ')}.`}
                {kept > 0 && ` ${kept} of them ${kept === 1 ? 'has' : 'have'} no score and ${kept === 1 ? 'keeps the' : 'keep their'} seat, so the scores decide about ${Math.max(0, seatN - kept)}.`}
              </>
            )}
            warnings={[
              onBoard.length > seats && `These are ${onBoard.length - seats} more than there are seats. Take someone off the board, or change the number of seats.`,
              unfinished > 0 && `${unfinished} of ${ranked.length} ranked candidates ${unfinished === 1 ? 'does' : 'do'} not have all ${cardCount} scorecards yet, so the order can still change.`,
              hasTie && `Rank ${topN} and rank ${topN + 1} are tied at ${ranked[topN].score} / 100. Decide between them by hand below.`,
            ]}
          >
            <label className="adm-iv-seats">
              <span className="adm-label">Seats</span>
              <input className="adm-input" type="number" min="1" max="200" value={seatsDraft} onChange={(e) => setSeatsDraft(e.target.value)} />
            </label>
            <Button
              variant="primary"
              icon={Trophy}
              disabled={!topN || busyKey === 'top'}
              onClick={() =>
                window.confirm(`${unfinished ? `Some scorecards are still missing (for ${unfinished} of them). ` : ''}Put the ${topN} highest scores on the Executive Board and mark everyone else who was scored as not selected?`) &&
                runIv('top', 'select-top', { seats: seatN }, (d) => `${d.selected} selected for the Executive Board.`)
              }
            >
              Select top {topN}
            </Button>
          </Task>
          <Task
            title="Give everyone a team and a position"
            text={toFill ? 'Takes what most of the panel chose. You can change it below, under Executive Board.' : onBoard.length ? 'Everyone with a scorecard has both. You can change them below, under Executive Board.' : 'After the seats are given.'}
          >
            <Button
              icon={ClipboardCheck}
              disabled={!toFill || busyKey === 'teams'}
              onClick={() =>
                runIv('teams', 'assign-teams', {}, (d) =>
                  `${d.placed} got the team and position with the most votes on the scorecards.${d.undecided ? ` ${d.undecided} had a tie or no answer: choose by hand.` : ''}`
                )
              }
            >
              Fill in from scorecards ({toFill})
            </Button>
          </Task>
          <Task
            title="Publish the results"
            badge={published ? <Badge tone="ok" icon={Eye}>Published</Badge> : <Badge tone="wait" icon={EyeOff}>Hidden</Badge>}
            text={published ? 'Students see their result, and the IETE Vault is open to the Executive Board.' : 'Students see no result yet, and the IETE Vault is closed.'}
          >
            <Button
              variant={published ? 'secondary' : 'success'}
              icon={published ? EyeOff : Eye}
              disabled={busyKey === 'publish'}
              onClick={() =>
                (published || window.confirm('Publish Executive Board results? Selected students will see their result in the portal and the IETE Vault opens to them.')) &&
                runIv('publish', 'settings', { settings: { resultsPublished: !published } }, published ? 'Results hidden and Vault closed.' : 'Results published! Vault is now open to EB.')
              }
            >
              {published ? 'Hide results' : 'Publish results'}
            </Button>
          </Task>
        </div>
      )}
      {step === 'board' && (
        <div className="adm-hub-subfilters">
          <Tabs
            items={[
              { id: 'ranking', label: 'Ranking', count: ranked.length },
              { id: 'selected', label: 'Executive Board', count: onBoard.length },
            ]}
            value={ebSub}
            onChange={(v) => { setEbSub(v); fresh(); }}
            label="Executive Board view"
          />
          <Button icon={UserPlus} disabled={!settings} aria-expanded={extra === 'add-eb'} onClick={() => setExtra(extra === 'add-eb' ? '' : 'add-eb')}>Add EB member</Button>
        </div>
      )}
      {step === 'board' && extra === 'add-eb' && <AddEbMember positions={settings.positions} runIv={runIv} busy={busyKey} onClose={() => setExtra('')} />}

      <ListTools
        key={step}
        tools={tools}
        placeholder="Search by name, roll number, email, phone, team or position"
        main={{
          times: { id: 'first', all: 'All first preferences', label: 'Show first preference' },
          interviews: { id: 'status', all: 'All interviews', label: 'Show interviews', every: true },
        }[step]}
        usual={{ forms: 'Newest form first', times: needing ? 'Oldest form first' : 'By interview time', interviews: 'Next interview first', board: 'By rank' }[step]}
      />

      {visible.length === 0 && tools.isArranged && !loading ? <NothingFound /> : visible.length === 0 ? (
        <div className="adm-list adm-empty">{emptyText()}</div>
      ) : (
        <PickList ids={visible.map((r) => r.id)} picked={picked} setPicked={setPicked} className={step === 'board' && !ranking ? 'is-placing' : ''}>
          {visible.map((row) => {
            const status = statusOf(row);
            return (
              <CandidateRow
                key={row.id}
                row={row}
                step={step}
                placing={step === 'board' && !ranking}
                isCut={ranking && !tools.field && row.rank === topN && visible.some((x) => x.rank === topN + 1)}
                status={step === 'board' ? row.ebStatus : status}
                choices={step === 'board' ? EB_CHOICES : ivChoices(status)}
                onStatus={(to) => (step === 'board' ? setBoardStatus([row], to) : setStatus([row], to))}
                onChange={(patch, okMsg) => update(row, patch, okMsg)}
                part={panel.id === row.id ? panel.part : ''}
                setPart={(part) => setPanel(part ? { id: row.id, part } : { id: '', part: '' })}
                cardCount={cardCount}
                canTell={Boolean(row.recruitment) && ahead(row)}
                board={board}
                interviews={interviews}
                runIv={runIv}
                busy={Boolean(busyKey)}
                isBusy={busyKey === row.id}
                emailTimes={emailTimes}
                showToast={showToast}
                onSaved={() => { closePanel(); load(); }}
                onDelete={() => del.ask([toDelete(row)])}
              />
            );
          })}
        </PickList>
      )}

      {ticked.length > 0 && (
        <PickBar count={ticked.length} onClear={() => setPicked(new Set())}>
          {needing && <Button size="sm" variant="primary" icon={CalendarClock} onClick={showPlanner}>Give a time ({ticked.length})</Button>}
          {step === 'board'
            ? <StatusTicked count={ticked.length} choices={EB_CHOICES} disabled={Boolean(busyKey)} onPick={(to) => setBoardStatus(ticked, to)} />
            : <StatusTicked count={ticked.length} choices={IV_CHOICES.filter(([id]) => !(step === 'times' && id === '') && !(needing && id === 'scheduled'))} disabled={Boolean(busyKey)} onPick={(to) => setStatus(ticked, to)} />}
          {step === 'times' && !needing && <Button size="sm" icon={CalendarClock} disabled={Boolean(busyKey)} title="Give them new times by themselves, also by first preference" onClick={() => { setAgain(true); showPlanner(); }}>Plan again ({ticked.length})</Button>}
          {showsTimes && <Button size="sm" icon={ArrowUpDown} disabled={Boolean(busyKey)} onClick={openRearranging}>Rearrange times ({ticked.length})</Button>}
          {showsTimes && <Button size="sm" icon={CalendarX2} disabled={!timed.length || Boolean(busyKey)} title="Take their interview time away" onClick={() => setStatus(timed, '')}>Unschedule ({timed.length})</Button>}
          {showsTimes && canEmail && (
            <Button size="sm" icon={Send} disabled={!ticked.some(ahead) || Boolean(busyKey)} onClick={() => askToEmail(ticked.filter(ahead))}>Email times ({ticked.filter(ahead).length})</Button>
          )}
          <DeleteTicked rows={ticked.map(toDelete)} onAsk={del.ask} disabled={Boolean(busyKey)} />
        </PickBar>
      )}
      {del.dialog}
    </>
  );
}
