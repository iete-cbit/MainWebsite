import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  CalendarClock,
  CalendarX2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Star,
  Trash2,
  Trophy,
  Undo2,
  Upload,
  UserMinus,
  UserPlus,
  UserX,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../utils/api';
import { downloadTextFile } from '../../utils/cmsExport';
import { TEAMS, headsToEvaluate, marksOf, officialForm, votesFor } from '../../utils/interviewPanel';
import { isAhead } from '../../utils/interviewPlan';
import { Actions, Badge, BulkBar, Button, Field, FormActions, PageHeader, SearchBar, Tabs, Tick } from './AdminUI';
import CustomFieldsEditor from './CustomFieldsEditor';
import { DeleteTicked, useDelete } from './DeleteRecords';
import EditDetails from './EditDetails';
import FormUpload from './FormUpload';
import { EvaluatedBadge, EvaluationSummary, FinalChoice, HeadsSuggest, PanelCard } from './InterviewPanel';
import { AutoSchedule, SlotEditor } from './InterviewSchedule';
import { fmtSlot, fmtTime, fmtShortDate, toCsv, matchesQuery } from './memberHelpers';

const IV_STATUS = {
  scheduled: { tone: 'info', icon: CalendarClock, label: 'Scheduled' },
  done: { tone: 'ok', icon: Check, label: 'Interviewed' },
  no_show: { tone: 'bad', icon: UserX, label: 'Did not join' },
  skipped: { icon: X, label: 'Skipped' },
};

/* ---------------------------------------------------------------- settings and small editors */

function RoundSettings({ settings, runIv, busy, onClose }) {
  const [form, setForm] = useState({ ...settings, positions: settings.positions.join('\n') });
  const [team, setTeam] = useState(TEAMS[0]);
  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });
  const questions = form.forms[team.id];
  const setQuestions = (list) => setForm({ ...form, forms: { ...form.forms, [team.id]: list } });
  const setQuestion = (i, patch) => setQuestions(questions.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const total = questions.reduce((s, q) => s + (Number(q.max) || 0), 0);
  const official = officialForm(team);
  const isOfficial = questions.length === official.length && official.every((q, i) => q.label === questions[i].label && q.max === Number(questions[i].max));
  const newRound = form.round.trim() !== settings.round;

  const save = async (e) => {
    e.preventDefault();
    const out = await runIv(
      'settings',
      'settings',
      {
        settings: {
          round: form.round,
          minutes: form.minutes,
          gap: form.gap,
          ebSeats: form.ebSeats,
          positions: form.positions.split('\n'),
          callServer: form.callServer,
          forms: form.forms,
          recruitment: { questions: form.recruitment.questions },
        },
      },
      newRound ? 'New round started. Earlier rounds stay saved.' : 'Round settings saved.'
    );
    if (out) onClose();
  };

  return (
    <form className="adm-card" onSubmit={save}>
      <div className="adm-card-head">
        <h3>Recruitment settings</h3>
        <Button size="icon" icon={X} onClick={onClose} aria-label="Close" title="Close" />
      </div>
      <div className="adm-fields">
        <Field label="Round name" required {...set('round')} />
        <Field label="Executive Board seats" type="number" min="1" max="200" {...set('ebSeats')} note="Nobody can be added once all of them are taken." />
        <Field label="Minutes per interview" type="number" min="5" max="120" {...set('minutes')} />
        <Field label="Minutes between interviews" type="number" min="0" max="60" {...set('gap')} note="For the panel to decide the marks and the position." />
        <Field label="Positions on the Executive Board" rows={6} {...set('positions')} note="One on each line. The heads choose from these after an interview, and you do in Ranking &amp; EB." />
        <Field
          label="Video call server"
          {...set('callServer')}
          note="Free, with no account. Change it only if calls stop opening: any Jitsi server that allows being shown inside other websites works."
        />
        {newRound && (
          <p className="adm-warn adm-wide">
            A new round name starts a fresh interview &amp; EB board: nobody is scheduled or scored,
            and last round&apos;s Executive Board can no longer buy from the Vault. Memberships do not change.
            Students send a new recruitment form.
          </p>
        )}
        <div className="adm-section-title adm-wide">Recruitment form</div>
        <p className="adm-wide adm-muted">Accepted members in their second year see this form on their dashboard. Whoever sends it becomes a candidate. Forms already sent keep their answers.</p>
        <CustomFieldsEditor
          questions
          empty="Add at least one question."
          fields={form.recruitment.questions}
          onChange={(questions) => setForm({ ...form, recruitment: { ...form.recruitment, questions } })}
        />
        <div className="adm-section-title adm-wide">Evaluation forms</div>
        <p className="adm-wide adm-muted">Each team head sees only the form of their own team. Evaluations already saved keep the questions they were given on.</p>
        <div className="adm-wide">
          <Tabs label="Team" value={team.id} onChange={(id) => setTeam(TEAMS.find((t) => t.id === id))} items={TEAMS.map((t) => ({ id: t.id, label: t.name }))} />
        </div>
        <div className="adm-wide adm-iv-criteria" key={team.id}>
          {questions.map((c, i) => (
            <div key={c.id || i} className="adm-iv-crit">
              <input
                className="adm-input"
                value={c.label}
                onChange={(e) => setQuestion(i, { label: e.target.value })}
                aria-label={`${team.name} question ${i + 1}`}
                maxLength={80}
                placeholder="What the head scores"
              />
              <input
                className="adm-input"
                type="number"
                min="1"
                max="100"
                value={c.max}
                onChange={(e) => setQuestion(i, { max: e.target.value })}
                aria-label={`Out of (${team.name} question ${i + 1})`}
                title="Out of"
              />
              <Button
                size="icon"
                variant="danger"
                icon={Trash2}
                aria-label={`Remove ${c.label || 'question'}`}
                title="Remove"
                disabled={questions.length <= 1}
                onClick={() => setQuestions(questions.filter((_, j) => j !== i))}
              />
            </div>
          ))}
          <div className="adm-iv-form-end">
            <Button size="sm" icon={Plus} disabled={questions.length >= 12} onClick={() => setQuestions([...questions, { id: '', label: '', max: 5 }])}>
              Add question
            </Button>
            {!isOfficial && <Button size="sm" onClick={() => setQuestions(official)}>Back to the official form</Button>}
            <strong>{team.name} form: {total} marks in all</strong>
          </div>
        </div>
      </div>
      <FormActions onCancel={onClose}>
        <Button type="submit" variant="primary" disabled={busy === 'settings'}>Save settings</Button>
      </FormActions>
    </form>
  );
}

function RoleEditor({ ivRow, runIv, busy, onDone }) {
  const [role, setRole] = useState(ivRow.ebRole || '');
  const save = async (e) => {
    e.preventDefault();
    const out = await runIv(ivRow.id, 'update', { id: ivRow.candidateId, patch: { ebRole: role } }, 'Position saved.');
    if (out) onDone();
  };
  return (
    <form onSubmit={save} className="adm-iv-sheet">
      <div className="adm-fields">
        <Field
          label="Position on the Executive Board (printed on their Vault ID card)"
          wide
          value={role}
          onChange={setRole}
          maxLength={60}
          placeholder="e.g. Treasurer, Design Lead"
        />
      </div>
      <FormActions onCancel={onDone}>
        <Button type="submit" variant="primary" disabled={busy}>Save position</Button>
      </FormActions>
    </form>
  );
}

/* ---------------------------------------------------------------- one candidate */

/** Everything about a candidate in one place: who they are, their membership, and their answers. */
function FormDetails({ row }) {
  const c = row.customer || {};
  const { submittedAt, answers } = row.recruitment;
  const about = [
    ['Name', c.name],
    ['Roll number', c.rollNo],
    ['Year', c.year],
    ['Branch and section', [c.branch, c.section && `Sec ${c.section}`].filter(Boolean).join(' · ')],
    ['Email', c.email],
    ['Official email', c.officialEmail],
    ['Phone', c.phone],
    ['Wing', c.wing],
    ['Membership', [row.member?.planName, row.member?.id].filter(Boolean).join(' · ')],
    ['Membership accepted on', row.member?.acceptedAt && fmtShortDate(row.member.acceptedAt)],
    ['IETE HQ member ID', row.member?.ieteMemberId],
    ['Form sent on', fmtSlot(submittedAt)],
  ].filter(([, value]) => value);
  return (
    <div className="adm-answers">
      <h4>Student</h4>
      <dl className="is-short">{about.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <h4>Answers</h4>
      <dl>
        {answers.map((a) => (
          <div key={a.id}>
            <dt>{a.label}</dt>
            <dd>{a.type === 'url' ? <a className="adm-link" href={a.value} target="_blank" rel="noopener noreferrer">{a.value}</a> : a.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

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

/* ---------------------------------------------------------------- the screen */

const TITLES = {
  form: 'Recruitment form',
  score: 'Evaluations',
  time: 'Interview time',
  role: 'Position',
  edit: 'Edit details',
};

const toDelete = (row) => ({ id: row.candidateId, name: row.customer?.name || row.candidateId, isCandidate: Boolean(row.recruitment) });
const deleteNote = (rows) =>
  [
    rows.some((r) => r.isCandidate) && 'The recruitment form, the interview time and all marks of this round are deleted. The membership stays, and the student can send the form again. If you upload the same sheet of form answers again, they come back.',
    rows.some((r) => !r.isCandidate) && 'Whoever has no recruitment form only leaves the Executive Board.',
  ].filter(Boolean).join(' ');

/**
 * EB recruitment: accepted second-year members who sent the recruitment form, from setting their
 * interview time to choosing the Executive Board. The server decides who is a candidate.
 */
export function RecruitmentAdmin({ showToast, setPlace }) {
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [tab, setTab] = useState('all'); // all | to_schedule | interviews | eb
  const [ivSub, setIvSub] = useState('all'); // all | scheduled | done | no_show | skipped
  const [ebSub, setEbSub] = useState('ranking'); // ranking | selected
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const [panel, setPanel] = useState({ id: '', kind: '' });
  const [topCard, setTopCard] = useState(''); // '' | 'settings' | 'add-eb'
  const [seatsDraft, setSeatsDraft] = useState(25);
  const [mailing, setMailing] = useState(''); // how far the emails are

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
  const closePanel = () => setPanel({ id: '', kind: '' });
  const bulk = async (job, rows, okMsg) => {
    if (await runIv('bulk', job, { ids: rows.map((r) => r.candidateId) }, okMsg)) setPicked(new Set());
  };
  const del = useDelete({
    remove: (ids) => api('/api/admin?action=interview-delete', { method: 'POST', body: { ids } }),
    note: deleteNote,
    showToast,
    onDone: () => {
      setPicked(new Set());
      closePanel();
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
    if (failed.length) showToast(`Emailed ${sent} of ${ids.length}. Not sent: ${failed.join(', ')}. They stay under "Email times".`, 'error');
    else showToast(`Interview time emailed to ${sent} student${sent === 1 ? '' : 's'}.`);
  };

  const schedule = async (plan, email) => {
    const n = plan.ids.length;
    if (!(await runIv('schedule', 'schedule', plan, `${n} interview${n === 1 ? '' : 's'} scheduled.`))) return;
    setPicked(new Set());
    setTab('interviews');
    setIvSub('scheduled');
    if (email) await emailTimes(plan.ids);
  };

  const settings = board?.settings;
  const published = Boolean(settings?.resultsPublished);
  const formOpen = settings?.recruitment.open !== false;
  const canEmail = Boolean(board?.email);
  const headCount = new Set((board?.panel || []).filter((p) => p.isHead).map((p) => p.teamId)).size;

  /* ---------------- Who is in which view */
  const everyone = useMemo(() => board?.candidates || [], [board]);
  const candidates = useMemo(() => everyone.filter((r) => r.recruitment), [everyone]);
  const toSchedule = candidates.filter((r) => !r.slotAt && !r.status);
  const interviews = candidates.filter((r) => r.slotAt || r.status);
  const ranked = candidates.filter((r) => r.rank).sort((a, b) => a.rank - b.rank);
  // Also members added by hand, who are not candidates and come first
  const onBoard = everyone.filter((r) => r.ebStatus === 'selected').sort((a, b) => (a.rank || 0) - (b.rank || 0));
  const ahead = (r) => isAhead(r, settings.minutes);
  const toEmail = interviews.filter((r) => ahead(r) && !r.notifiedAt);

  const bySlot = (a, b) => String(a.slotAt || '9').localeCompare(String(b.slotAt || '9'));
  const byForm = (a, b) => String(b.recruitment?.submittedAt || '').localeCompare(String(a.recruitment?.submittedAt || ''));
  const lists = {
    all: [...candidates].sort(byForm),
    to_schedule: [...toSchedule].sort(byForm).reverse(),
    interviews: interviews.filter((r) => ivSub === 'all' || r.status === ivSub).sort(bySlot),
    eb: ebSub === 'ranking' ? ranked : onBoard,
  };
  const visible = lists[tab].filter((r) => matchesQuery(r, search));
  const ranking = tab === 'eb' && ebSub === 'ranking';

  const ticked = visible.filter((r) => picked.has(r.id));
  const timed = ticked.filter((r) => r.slotAt && r.status === 'scheduled');
  const showsTimes = tab === 'interviews' && (ivSub === 'all' || ivSub === 'scheduled');
  const mailTo = ticked.length ? ticked.filter(ahead) : toEmail;

  const unfinished = ranked.filter((r) => headsToEvaluate(board?.panel || [], r.evaluations).length > 0).length;
  const toFill = onBoard.filter((r) => r.evaluations?.length && !(r.team && r.ebRole)).length;
  const seats = settings?.ebSeats || 25;
  const seatN = Math.max(1, Number(seatsDraft) || seats);
  // Board members without a score, such as those added by hand, keep their seat
  const kept = onBoard.filter((r) => !r.rank).length;
  const topN = Math.min(ranked.length, Math.max(0, seatN - kept));
  const hasTie = topN > 0 && ranked.length > topN && ranked[topN - 1].score === ranked[topN].score;
  const perTeam = [...(board?.teams || []).map((t) => [t, onBoard.filter((r) => r.team === t).length]), ['No team yet', onBoard.filter((r) => !r.team).length]];

  const exportCsv = () => {
    // Every question anybody answered, and every team's questions: the form as it is now, and any older one
    const asked = [...new Map(candidates.flatMap((r) => r.recruitment.answers).map((a) => [a.id, a.label])).entries()];
    const sheets = TEAMS.map((t) => {
      const used = everyone.flatMap((x) => (x.evaluations || []).filter((e) => e.forTeam === t.id).flatMap((e) => e.form));
      return { ...t, questions: [...new Map([...used, ...(settings?.forms[t.id] || [])].map((q) => [q.id, q])).values()] };
    });
    const rows = [[
      'Name', 'Roll No', 'Email', 'Phone', 'Year', 'Branch', 'Section', 'Membership ID', 'Plan',
      'Recruitment form sent', ...asked.map(([, label]) => label),
      'Interview Time (IST)', 'Interview Status', 'Score /100', 'Rank', 'Executive Board', 'Final position',
      'Final team', 'Teams recommended', 'Positions recommended', 'Heads who evaluated', ...sheets.flatMap((t) => [
        `${t.name} head`, ...t.questions.map((q) => `${t.name}: ${q.label} /${q.max}`), `${t.name}: total`, `${t.name}: best team`, `${t.name}: position`, `${t.name}: comments`,
      ]),
    ]];
    const suggested = (field, r) => votesFor(field, r.evaluations).map((v) => `${v.choice}: ${v.votes}`).join('; ');
    [...candidates, ...onBoard.filter((r) => !r.recruitment)].forEach((r) => {
      const c = r.customer || {};
      const answers = r.recruitment?.answers || [];
      rows.push([
        c.name, c.rollNo, c.email, c.phone, c.year, c.branch, c.section, r.member?.id, r.planName,
        fmtSlot(r.recruitment?.submittedAt), ...asked.map(([id]) => answers.find((a) => a.id === id)?.value),
        r.recruitment ? fmtSlot(r.slotAt) : '', r.recruitment ? IV_STATUS[r.status]?.label || 'To schedule' : r.source === 'manual' ? 'Added by hand' : 'Chosen without a form', r.score, r.rank,
        r.ebStatus === 'selected' ? 'yes' : r.ebStatus === 'not_selected' ? 'no' : '', r.ebRole,
        r.team, suggested('team', r), suggested('position', r), r.evaluations?.length || '',
        ...sheets.flatMap((t) => {
          const e = (r.evaluations || []).filter((x) => x.forTeam === t.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
          return [e && `${e.by}${e.byAdmin ? ' (changed by the admin)' : ''}`, ...t.questions.map((q) => e?.marks[q.id]), e ? marksOf(e.form, e.marks) : '', e?.team, e?.position, e?.comment];
        }),
      ]);
    });
    downloadTextFile(`cbit-iete-eb-recruitment-${settings?.round || 'all'}.csv`, toCsv(rows), 'text/csv;charset=utf-8');
  };

  const emptyText = () => {
    if (loading) return 'Loading...';
    if (search) return 'Nobody matches your search.';
    if (tab === 'all') return 'No candidates yet. Accepted second-year members appear here after they send the recruitment form.';
    if (tab === 'to_schedule') return 'Nobody is waiting for an interview time.';
    if (ranking) return 'Nobody is evaluated yet.';
    if (tab === 'eb') return 'Nobody is on the Executive Board yet.';
    return 'No interviews in this view.';
  };

  return (
    <>
      <PageHeader
        title="EB Recruitment"
        text="Accepted members in their second year who sent the recruitment form. Read their answers, set interview times, see what the team heads said, and choose the Executive Board."
      >
        <Button icon={RefreshCw} spin={loading} onClick={load}>Refresh</Button>
        <Button icon={Download} disabled={!board} onClick={exportCsv}>Export CSV</Button>
        <Button icon={Upload} disabled={!board} onClick={() => setTopCard(topCard === 'upload' ? '' : 'upload')}>Upload form answers</Button>
        <Button icon={Settings2} disabled={!board} onClick={() => setTopCard(topCard === 'settings' ? '' : 'settings')}>Settings</Button>
      </PageHeader>

      <div className="adm-hub-controls">
        <div className="adm-card adm-hub-ctrl">
          <div className="adm-hub-ctrl-info">
            <div className="adm-hub-ctrl-title">
              <strong>Recruitment form</strong>
              {settings && (formOpen ? <Badge tone="ok" icon={CheckCircle2}>Open</Badge> : <Badge tone="bad" icon={XCircle}>Closed</Badge>)}
            </div>
            <span className="adm-muted">
              {formOpen ? 'Accepted second-year members see it on their dashboard.' : 'Nobody can send the form now.'}
            </span>
          </div>
          <Button
            size="sm"
            variant={formOpen ? 'danger' : 'success'}
            icon={formOpen ? XCircle : CheckCircle2}
            disabled={!settings || busyKey === 'form-open'}
            onClick={() => runIv('form-open', 'settings', { settings: { recruitment: { open: !formOpen } } }, formOpen ? 'Recruitment form closed.' : 'Recruitment form open.')}
          >
            {formOpen ? 'Close form' : 'Open form'}
          </Button>
        </div>

        <div className="adm-card adm-hub-ctrl">
          <div className="adm-hub-ctrl-info">
            <div className="adm-hub-ctrl-title">
              <strong>EB Results &amp; Vault</strong>
              {settings && (published ? <Badge tone="ok" icon={Eye}>Published</Badge> : <Badge tone="wait" icon={EyeOff}>Hidden</Badge>)}
            </div>
            <span className="adm-muted">
              Round {settings?.round || '—'} · {onBoard.length} of {seats} seats taken · Vault {published ? 'open to EB' : 'closed'}.
            </span>
          </div>
          <Button
            size="sm"
            variant={published ? 'secondary' : 'success'}
            icon={published ? EyeOff : Eye}
            disabled={!settings || busyKey === 'publish'}
            onClick={() =>
              (published || window.confirm('Publish Executive Board results? Selected students will see their result in the portal and the IETE Vault opens to them.')) &&
              runIv('publish', 'settings', { settings: { resultsPublished: !published } }, published ? 'Results hidden and Vault closed.' : 'Results published! Vault is now open to EB.')
            }
          >
            {published ? 'Hide results' : 'Publish results'}
          </Button>
        </div>
      </div>

      {topCard === 'settings' && settings && (
        <RoundSettings key={JSON.stringify(settings)} settings={settings} runIv={runIv} busy={busyKey} onClose={() => setTopCard('')} />
      )}
      {topCard === 'upload' && (
        <FormUpload kind="recruitment" showToast={showToast} onClose={() => setTopCard('')} onDone={() => { setTopCard(''); load(); }} />
      )}
      {board?.waiting?.length > 0 && (
        <p className="adm-muted">
          {board.waiting.length === 1 ? '1 more form waits' : `${board.waiting.length} more forms wait`} for the membership to be accepted: {board.waiting.join(', ')}.
        </p>
      )}
      {topCard === 'add-eb' && <AddEbMember positions={settings.positions} runIv={runIv} busy={busyKey} onClose={() => setTopCard('')} />}
      {mailing && <p className="adm-panel text-sm" role="status">{mailing}</p>}

      <Tabs
        items={[
          { id: 'all', label: 'All candidates', count: candidates.length },
          { id: 'to_schedule', label: 'To schedule', count: toSchedule.length },
          { id: 'interviews', label: 'Interviews', count: interviews.length },
          { id: 'eb', label: 'Ranking & EB', count: onBoard.length },
        ]}
        value={tab}
        onChange={(next) => { setTab(next); setPicked(new Set()); closePanel(); }}
        label="Recruitment stage"
      />

      {tab === 'to_schedule' && visible.length > 0 && (
        <AutoSchedule
          key={[settings.minutes, settings.gap, settings.dayStart, settings.dayEnd, settings.offDays].join()}
          settings={settings}
          chosen={ticked.length ? ticked : visible}
          ticked={ticked.length > 0}
          scheduled={interviews}
          canEmail={canEmail}
          busy={Boolean(busyKey)}
          onSchedule={schedule}
        />
      )}

      {tab === 'interviews' && (
        <div className="adm-hub-subfilters">
          <Tabs
            items={[
              { id: 'all', label: 'All', count: interviews.length },
              ...Object.entries(IV_STATUS).map(([id, { label }]) => ({ id, label, count: interviews.filter((r) => r.status === id).length })),
            ]}
            value={ivSub}
            onChange={(v) => { setIvSub(v); setPicked(new Set()); closePanel(); }}
            label="Interview status"
          />
        </div>
      )}
      {tab === 'interviews' && board && <PanelCard board={board} showToast={showToast} setPlace={setPlace} />}

      {tab === 'eb' && (
        <>
          <div className="adm-card">
            <div className="adm-iv-bulk">
              <label className="adm-iv-seats">
                <span className="adm-label">Seats</span>
                <input className="adm-input" type="number" min="1" max="200" value={seatsDraft} onChange={(e) => setSeatsDraft(e.target.value)} />
              </label>
              <div className="adm-hub-bulk-btns">
                <Button
                  variant="primary"
                  icon={Trophy}
                  disabled={!topN || busyKey === 'top'}
                  onClick={() =>
                    window.confirm(`${unfinished ? `Not every head has evaluated everyone yet (${unfinished} left). ` : ''}Put the ${topN} highest scores on the Executive Board and mark everyone else who was scored as not selected?`) &&
                    runIv('top', 'select-top', { seats: seatN }, (d) => `${d.selected} selected for the Executive Board.`)
                  }
                >
                  Select top {topN}
                </Button>
                <Button
                  icon={ClipboardCheck}
                  disabled={!toFill || busyKey === 'teams'}
                  onClick={() =>
                    runIv('teams', 'assign-teams', {}, (d) =>
                      `${d.placed} got the team and position most heads chose.${d.undecided ? ` ${d.undecided} had a tie or no answer: choose by hand.` : ''}`
                    )
                  }
                >
                  Fill teams and positions ({toFill})
                </Button>
                <Button icon={UserPlus} disabled={!settings} onClick={() => setTopCard(topCard === 'add-eb' ? '' : 'add-eb')}>Add EB member</Button>
              </div>
            </div>
            <p className="adm-head-text">
              <strong>{onBoard.length} of {seats} seats taken.</strong>{' '}
              {onBoard.length > 0 && `${perTeam.filter(([, n]) => n).map(([name, n]) => `${name} ${n}`).join(', ')}.`}
              {kept > 0 && ` ${kept} of them ${kept === 1 ? 'has' : 'have'} no score and ${kept === 1 ? 'keeps the' : 'keep their'} seat, so the scores decide about ${Math.max(0, seatN - kept)}.`}
            </p>
            {onBoard.length > seats && (
              <p className="adm-warn">These are {onBoard.length - seats} more than there are seats. Take someone off the board, or change the number of seats.</p>
            )}
            {unfinished > 0 && (
              <p className="adm-warn">
                {unfinished} of {ranked.length} ranked candidates {unfinished === 1 ? 'is' : 'are'} not yet evaluated by all {headCount} heads, so the order can still change.
              </p>
            )}
            {hasTie && (
              <p className="adm-warn">
                Rank {topN} and rank {topN + 1} are tied at {ranked[topN].score} / 100. Decide between them by hand below.
              </p>
            )}
          </div>
          <div className="adm-hub-subfilters">
            <Tabs
              items={[
                { id: 'ranking', label: 'Ranking', count: ranked.length },
                { id: 'selected', label: 'Executive Board', count: onBoard.length },
              ]}
              value={ebSub}
              onChange={(v) => { setEbSub(v); setPicked(new Set()); closePanel(); }}
              label="Executive Board view"
            />
          </div>
        </>
      )}

      {visible.length > 0 && (
        <BulkBar rows={visible} picked={picked} setPicked={setPicked} hint={tab === 'to_schedule' ? 'Nobody ticked: everyone below gets a time' : 'Tick people to do something with many at once'}>
          {tab === 'to_schedule' && (
            <Button
              size="sm" icon={X} disabled={!ticked.length || Boolean(busyKey)}
              title="No interview for them. You can bring them back under Interviews."
              onClick={() => bulk('skip', ticked, `${ticked.length} moved to Skipped (under Interviews).`)}
            >
              Skip ({ticked.length})
            </Button>
          )}
          {showsTimes && (
            <Button
              size="sm" icon={Send} disabled={!mailTo.length || Boolean(busyKey) || !canEmail}
              title={canEmail ? '' : 'Email is not set up on the server (BREVO_API_KEY)'}
              onClick={() => window.confirm(`Email ${mailTo.length === 1 ? '1 student' : `${mailTo.length} students`} their interview time?`) && emailTimes(mailTo.map((r) => r.candidateId))}
            >
              Email times ({mailTo.length})
            </Button>
          )}
          {showsTimes && (
            <Button
              size="sm" icon={CalendarX2} disabled={!timed.length || Boolean(busyKey)}
              onClick={() => {
                const told = timed.filter((r) => r.notifiedAt).length;
                if (window.confirm(`Take the interview time away from ${timed.length === 1 ? '1 student' : `${timed.length} students`}? They go back to "To schedule".${told ? ` ${told} of them got an email with the old time. They get a new one when you set another time.` : ''}`)) {
                  bulk('remove-times', timed, `${timed.length} moved back to To schedule.`);
                }
              }}
            >
              Remove times ({timed.length})
            </Button>
          )}
          <DeleteTicked rows={ticked.map(toDelete)} onAsk={del.ask} disabled={Boolean(busyKey)} />
        </BulkBar>
      )}
      {del.dialog}

      <SearchBar value={search} onChange={setSearch} placeholder="Search by name, roll number, email, phone, team or position" />

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

      {visible.length === 0 ? (
        <div className="adm-list adm-empty">{emptyText()}</div>
      ) : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <colgroup>
              <col className="adm-col-id" />
              <col />
              <col className="adm-col-status adm-col-status--wide" />
              <col className="adm-col-actions adm-col-actions--wide" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">{tab === 'eb' ? 'Rank' : tab === 'all' || tab === 'to_schedule' ? 'Form sent' : 'Interview'}</th>
                <th scope="col">Candidate</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const c = row.customer || {};
                const st = IV_STATUS[row.status];
                const open = panel.id === row.id ? panel.kind : '';
                const isBusy = busyKey === row.id;
                const isCandidate = Boolean(row.recruitment);
                const isEb = row.ebStatus === 'selected';
                const cut = ranking && row.rank === topN && visible.some((x) => x.rank === topN + 1);
                const day = tab === 'all' || tab === 'to_schedule' ? row.recruitment?.submittedAt : isCandidate ? row.slotAt : '';
                const button = (kind, label, icon) => (
                  <Button size="sm" icon={icon} aria-expanded={open === kind} onClick={() => setPanel(open === kind ? { id: '', kind: '' } : { id: row.id, kind })}>
                    {label}
                  </Button>
                );
                return (
                  <React.Fragment key={row.id}>
                    <tr className={`adm-row ${cut ? 'adm-iv-cut' : ''}`}>
                      <td>
                        <Tick id={row.id} picked={picked} setPicked={setPicked} />
                        {tab === 'eb' && row.rank ? <div className="adm-iv-rank">#{row.rank}</div> : (day ? (
                          <>
                            <div className="adm-id">{fmtTime(day)}</div>
                            <div className="adm-muted">{fmtShortDate(day)}</div>
                          </>
                        ) : <div className="adm-muted">{isCandidate ? 'No time yet' : row.source === 'manual' ? 'Added by hand' : 'Chosen without a form'}</div>)}
                      </td>

                      <td>
                        <strong>{c.name || '—'}</strong>
                        <div>{[c.rollNo, [c.branch, c.year].filter(Boolean).join(' '), c.section && `Sec ${c.section}`].filter(Boolean).join(' · ')}</div>
                        {row.member?.yearDoubt && <div className="adm-warn">{row.member.yearDoubt}</div>}
                        {c.email && <div>{c.email}</div>}
                        {c.phone && <div className="adm-muted">{c.phone}</div>}
                        {(row.recruitment?.answers || []).filter((a) => a.type === 'select').map((a) => (
                          <div key={a.id} className="adm-muted">{a.label} <strong>{a.value}</strong></div>
                        ))}
                        {tab === 'eb'
                          ? <HeadsSuggest evaluations={row.evaluations} />
                          : isEb && (row.team || row.ebRole) && <div className="adm-ok">{[row.team && `${row.team} team`, row.ebRole].filter(Boolean).join(' · ')}</div>}
                      </td>

                      <td>
                        <div className="adm-hub-tracks">
                          <div className="adm-badges">
                            {row.score !== null && isCandidate && <Badge tone="info" icon={Star}>{row.score}/100</Badge>}
                            {isCandidate && (st ? <Badge tone={st.tone} icon={st.icon}>{st.label}</Badge> : <Badge>To schedule</Badge>)}
                            {isEb && <Badge tone="ok" icon={Award}>EB</Badge>}
                            {row.ebStatus === 'not_selected' && <Badge>Not selected</Badge>}
                            {isCandidate && <EvaluatedBadge ivRow={row} heads={headCount} />}
                          </div>
                          {tab === 'all' && row.slotAt && <div className="adm-muted">{fmtSlot(row.slotAt)}</div>}
                          {tab === 'interviews' && ahead(row) && canEmail && (
                            <div className={row.notifiedAt ? 'adm-muted' : 'adm-warn'}>{row.notifiedAt ? 'Time emailed' : 'Not emailed yet'}</div>
                          )}
                          {tab === 'eb' && isEb && (
                            <FinalChoice
                              ivRow={row}
                              teams={board.teams || []}
                              positions={settings.positions}
                              name={c.name}
                              busy={isBusy}
                              onChange={(patch, okMsg) => update(row, patch, okMsg)}
                              onType={() => setPanel({ id: row.id, kind: 'role' })}
                            />
                          )}
                        </div>
                      </td>

                      <td>
                        <Actions>
                          {isCandidate && row.status === 'scheduled' && (
                            <Button size="sm" variant="primary" icon={Video} onClick={() => window.open(row.callLink, '_blank', 'noopener')}>Join call</Button>
                          )}
                          {isCandidate && button('form', 'Full form', FileText)}
                          {isCandidate && tab !== 'eb' && button('time', row.slotAt ? 'Change time' : 'Set time', Clock)}
                          {isCandidate && tab !== 'to_schedule' && (row.slotAt || row.score !== null) && button('score', 'Evaluations', Star)}
                          {tab === 'interviews' && row.status === 'scheduled' && (
                            <Button size="sm" icon={UserX} disabled={isBusy} onClick={() => update(row, { status: 'no_show' }, `${c.name} marked Did not join.`)}>No show</Button>
                          )}
                          {tab === 'interviews' && ahead(row) && canEmail && (
                            <Button
                              size="sm"
                              icon={Send}
                              disabled={isBusy}
                              onClick={() => runIv(row.id, 'notify', { ids: [row.candidateId] }, (d) => (d.sent ? `Time emailed to ${c.name}.` : 'The email could not be sent. Please check the address.'))}
                            >
                              {row.notifiedAt ? 'Email again' : 'Email time'}
                            </Button>
                          )}
                          {tab === 'to_schedule' && (
                            <Button size="sm" icon={X} disabled={isBusy} onClick={() => update(row, { status: 'skipped' }, `${c.name} moved to Skipped (under Interviews).`)}>Skip</Button>
                          )}
                          {tab === 'interviews' && row.status === 'skipped' && (
                            <Button size="sm" icon={Undo2} disabled={isBusy} onClick={() => update(row, { status: row.slotAt ? 'scheduled' : '' }, `${c.name} brought back.`)}>Bring back</Button>
                          )}
                          {tab === 'eb' && row.source !== 'manual' && (isEb ? (
                            <Button
                              size="sm"
                              variant="danger"
                              icon={UserMinus}
                              disabled={isBusy}
                              onClick={() =>
                                window.confirm(`Remove ${c.name} from the Executive Board?`) &&
                                update(row, { ebStatus: isCandidate ? 'not_selected' : '' }, `${c.name} removed from Executive Board.`)
                              }
                            >
                              Remove EB
                            </Button>
                          ) : (
                            <Button size="sm" variant="success" icon={UserPlus} disabled={isBusy} onClick={() => update(row, { ebStatus: 'selected' }, `${c.name} added to Executive Board.`)}>Make EB</Button>
                          ))}
                          {button('edit', 'Edit details', Pencil)}
                          <Button size="sm" variant="danger" icon={Trash2} disabled={isBusy} onClick={() => del.ask([toDelete(row)])} aria-label={`Delete ${c.name}`}>Delete</Button>
                        </Actions>
                      </td>
                    </tr>

                    {open && (
                      <tr className="adm-panel-row">
                        <td colSpan={4}>
                          <div className="adm-panel">
                            <h3>{TITLES[open]}: {c.name}</h3>
                            {open === 'form' && <FormDetails row={row} />}
                            {open === 'score' && <EvaluationSummary ivRow={row} board={board} runIv={runIv} busy={Boolean(busyKey)} />}
                            {open === 'time' && (
                              <SlotEditor row={row} others={interviews} settings={settings} canEmail={canEmail} runIv={runIv} busy={Boolean(busyKey)} emailTimes={emailTimes} onDone={closePanel} />
                            )}
                            {open === 'edit' && (
                              <EditDetails id={row.candidateId} details={{ ...c, year: row.member?.year || c.year }} showToast={showToast} onSaved={() => { closePanel(); load(); }} onCancel={closePanel} />
                            )}
                            {open === 'role' && <RoleEditor ivRow={row} runIv={runIv} busy={Boolean(busyKey)} onDone={closePanel} />}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
