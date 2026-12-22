import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  CalendarClock,
  Check,
  Clock,
  Download,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Star,
  Trash2,
  Trophy,
  UserMinus,
  UserPlus,
  UserX,
  Undo2,
  Video,
  X,
} from 'lucide-react';
import { api } from '../../utils/api';
import { downloadTextFile } from '../../utils/cmsExport';
import { Actions, Badge, Button, Field, FormActions, PageHeader, SearchBar, Tabs } from './AdminUI';

/* Interview times are always shown and entered in India time, whatever the laptop's clock says. */
const IST_OFFSET_MS = 330 * 60 * 1000;

function fmtSlot(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtTime(iso) {
  return new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
}

function toIstInput(iso) {
  if (!iso) return '';
  return new Date(new Date(iso).getTime() + IST_OFFSET_MS).toISOString().slice(0, 16);
}

function fromIstInput(value) {
  return value ? new Date(`${value}:00+05:30`).toISOString() : '';
}

function todayIst() {
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Opens the call with a name filled in, so the student sees who is calling. */
function withName(link, name) {
  if (!link) return '';
  try {
    const u = new URL(link);
    if (u.hostname === 'meet.jit.si' && !u.hash) {
      u.hash = `userInfo.displayName=${encodeURIComponent(JSON.stringify(name))}&config.prejoinConfig.enabled=true`;
    }
    return u.toString();
  } catch {
    return link;
  }
}

function toCsv(rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return rows.map((r) => r.map(esc).join(',')).join('\n');
}

const STATUS = {
  scheduled: { tone: 'info', icon: CalendarClock, label: 'Scheduled' },
  done: { tone: 'ok', icon: Check, label: 'Interviewed' },
  no_show: { tone: 'bad', icon: UserX, label: 'Did not join' },
  skipped: { icon: X, label: 'Skipped' },
};

function useBoard(showToast) {
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setBoard(await api('/api/admin?action=interviews'));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  /** Runs an interview action; the server answers with the whole board, so the screen stays in step. */
  const run = async (key, job, body, okMsg) => {
    setBusy(key);
    try {
      const data = await api(`/api/admin?action=interview-${job}`, { method: 'POST', body });
      setBoard({ settings: data.settings, candidates: data.candidates, email: data.email });
      if (okMsg) showToast(typeof okMsg === 'function' ? okMsg(data) : okMsg);
      return data;
    } catch (err) {
      showToast(err.message, 'error');
      return null;
    } finally {
      setBusy('');
    }
  };

  return { board, loading, error, busy, reload, run };
}

/* ---------------------------------------------------------------- settings */

function RoundSettings({ settings, run, busy, onClose }) {
  const [form, setForm] = useState(() => ({
    ...settings,
    criteria: settings.criteria.map((c) => ({ ...c })),
  }));
  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });
  const setCrit = (i, patch) =>
    setForm({ ...form, criteria: form.criteria.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const total = form.criteria.reduce((s, c) => s + (Number(c.max) || 0), 0);
  const newRound = form.round.trim() !== settings.round;

  const save = async (e) => {
    e.preventDefault();
    const out = await run('settings', 'settings', {
      settings: {
        round: form.round,
        appliedFrom: form.appliedFrom,
        minutes: form.minutes,
        ebSeats: form.ebSeats,
        criteria: form.criteria.map((c) => ({ ...c, max: Number(c.max) })),
      },
    }, newRound ? 'New round started. Earlier rounds are kept on record.' : 'Round settings saved.');
    if (out) onClose();
  };

  return (
    <form className="adm-card" onSubmit={save}>
      <div className="adm-card-head">
        <h3>Round settings</h3>
        <Button size="icon" icon={X} onClick={onClose} aria-label="Close" title="Close" />
      </div>
      <div className="adm-fields">
        <Field label="Round name" required {...set('round')} />
        <Field
          label="Include applications made on or after"
          type="date"
          {...set('appliedFrom')}
        />
        <Field label="Minutes per interview" type="number" min="5" max="120" {...set('minutes')} />
        <Field label="Executive Board seats" type="number" min="1" max="200" {...set('ebSeats')} />
        {newRound && (
          <p className="adm-warn adm-wide">
            A new round name starts a fresh board: nobody is scheduled or scored, and last round's
            Executive Board can no longer buy from the Vault. Earlier rounds stay saved.
          </p>
        )}
        <div className="adm-section-title adm-wide">Scoring sheet (total {total} marks)</div>
        <div className="adm-wide adm-iv-criteria">
          {form.criteria.map((c, i) => (
            <div key={c.id || i} className="adm-iv-crit">
              <input
                className="adm-input"
                value={c.label}
                onChange={(e) => setCrit(i, { label: e.target.value })}
                aria-label={`Criterion ${i + 1}`}
                placeholder="e.g. Technical knowledge"
              />
              <input
                className="adm-input"
                type="number"
                min="1"
                max="100"
                value={c.max}
                onChange={(e) => setCrit(i, { max: e.target.value })}
                aria-label={`Out of (criterion ${i + 1})`}
                title="Out of"
              />
              <Button
                size="icon"
                variant="danger"
                icon={Trash2}
                aria-label={`Remove ${c.label || 'criterion'}`}
                title="Remove"
                disabled={form.criteria.length <= 1}
                onClick={() => setForm({ ...form, criteria: form.criteria.filter((_, j) => j !== i) })}
              />
            </div>
          ))}
          <div>
            <Button
              size="sm"
              icon={Plus}
              disabled={form.criteria.length >= 12}
              onClick={() => setForm({ ...form, criteria: [...form.criteria, { id: '', label: '', max: 10 }] })}
            >
              Add criterion
            </Button>
          </div>
        </div>
      </div>
      <FormActions onCancel={onClose}>
        <Button type="submit" variant="primary" disabled={busy === 'settings'}>Save settings</Button>
      </FormActions>
    </form>
  );
}

/* ---------------------------------------------------------------- score sheet */

function ScoreSheet({ row, settings, interviewer, setInterviewer, run, busy }) {
  const mineKey = interviewer.trim().toLowerCase();
  const mine = row.scores?.[mineKey];
  const [marks, setMarks] = useState(() => ({ ...(mine?.marks || {}) }));
  const [comment, setComment] = useState(mine?.comment || '');
  useEffect(() => {
    setMarks({ ...(mine?.marks || {}) });
    setComment(mine?.comment || '');
  }, [mineKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const max = settings.criteria.reduce((s, c) => s + c.max, 0);
  const got = settings.criteria.reduce((s, c) => s + (Number(marks[c.id]) || 0), 0);
  const others = Object.entries(row.scores || {}).filter(([k]) => k !== mineKey);

  const save = (e) => {
    e.preventDefault();
    run(row.candidateId, 'score', { id: row.candidateId, interviewer, marks, comment }, `Score saved for ${row.customer?.name}.`);
  };

  return (
    <form onSubmit={save} className="adm-iv-sheet">
      <div className="adm-fields">
        <Field
          label="Your name (interviewer)"
          required
          value={interviewer}
          onChange={setInterviewer}
          placeholder="e.g. Priya (Chairperson)"
        />
        <div className="adm-iv-total" aria-live="polite">
          <span className="adm-label">Your total</span>
          <strong>{got} / {max}</strong>
          <span className="adm-muted">{max ? Math.round((got / max) * 100) : 0} out of 100</span>
        </div>
        {settings.criteria.map((c) => (
          <Field
            key={c.id}
            label={`${c.label} (out of ${c.max})`}
            type="number"
            min="0"
            max={c.max}
            step="0.5"
            required
            inputMode="decimal"
            value={marks[c.id] ?? ''}
            onChange={(v) => setMarks({ ...marks, [c.id]: v })}
          />
        ))}
        <Field label="Comments (only the panel sees these)" wide rows={2} value={comment} onChange={setComment} />
      </div>
      <FormActions>
        <Button type="submit" variant="primary" icon={Star} disabled={busy === row.candidateId}>
          {mine ? 'Update my score' : 'Save my score'}
        </Button>
      </FormActions>
      {others.length > 0 && (
        <div className="adm-iv-others">
          <div className="adm-label">Other panel members</div>
          {others.map(([key, sheet]) => {
            const total = settings.criteria.reduce((s, c) => s + (Number(sheet.marks?.[c.id]) || 0), 0);
            return (
              <div key={key} className="adm-iv-other">
                <div>
                  <strong>{sheet.by}</strong>: {total} / {max}
                  {sheet.comment && <div className="adm-muted">{sheet.comment}</div>}
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  icon={Trash2}
                  disabled={busy === row.candidateId}
                  onClick={() =>
                    window.confirm(`Remove ${sheet.by}'s score for ${row.customer?.name}?`) &&
                    run(row.candidateId, 'remove-score', { id: row.candidateId, interviewer: key }, 'Score removed.')
                  }
                >
                  Remove
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </form>
  );
}

/* ---------------------------------------------------------------- time, link and post */

function SlotEditor({ row, settings, run, busy, onDone }) {
  const [when, setWhen] = useState(toIstInput(row.slotAt));
  const [minutes, setMinutes] = useState(row.minutes || settings.minutes);
  const [link, setLink] = useState(row.callUrl || '');

  const save = async (e) => {
    e.preventDefault();
    const out = await run(row.candidateId, 'schedule', { id: row.candidateId, slotAt: fromIstInput(when), minutes }, 'Interview time saved.');
    if (out && link !== (row.callUrl || '')) {
      await run(row.candidateId, 'update', { id: row.candidateId, patch: { callUrl: link } }, 'Meeting link saved.');
    }
    if (out) onDone();
  };

  return (
    <form onSubmit={save} className="adm-iv-sheet">
      <div className="adm-fields">
        <Field label="Date and time (India time)" type="datetime-local" required value={when} onChange={setWhen} />
        <Field label="Minutes" type="number" min="5" max="120" value={minutes} onChange={setMinutes} />
        <Field
          label="Your own meeting link (optional)"
          wide
          type="url"
          placeholder="Leave empty to use the website's video room. Or paste a Google Meet / Zoom link."
          value={link}
          onChange={setLink}
        />
      </div>
      <FormActions onCancel={onDone}>
        {row.slotAt && (
          <Button
            variant="danger"
            disabled={busy === row.candidateId}
            onClick={async () => {
              const out = await run(row.candidateId, 'schedule', { id: row.candidateId, slotAt: '' }, 'Time removed.');
              if (out) onDone();
            }}
          >
            Remove time
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={busy === row.candidateId}>Save time</Button>
      </FormActions>
    </form>
  );
}

function RoleEditor({ row, run, busy, onDone }) {
  const [role, setRole] = useState(row.ebRole || '');
  const save = async (e) => {
    e.preventDefault();
    const out = await run(row.candidateId, 'update', { id: row.candidateId, patch: { ebRole: role } }, 'Post saved.');
    if (out) onDone();
  };
  return (
    <form onSubmit={save} className="adm-iv-sheet">
      <div className="adm-fields">
        <Field
          label="Post on the Executive Board (printed on their ID card)"
          wide
          value={role}
          onChange={setRole}
          placeholder="e.g. Technical Head, Treasurer, Design Lead"
        />
      </div>
      <FormActions onCancel={onDone}>
        <Button type="submit" variant="primary" disabled={busy === row.candidateId}>Save post</Button>
      </FormActions>
    </form>
  );
}

/* ---------------------------------------------------------------- cards above the list */

function BulkScheduler({ settings, picked, setPicked, waiting, run, busy }) {
  const [form, setForm] = useState({ date: todayIst(), time: '10:00', minutes: settings.minutes, gap: 5 });
  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });
  const count = picked.size;
  const start = form.date && form.time ? new Date(`${form.date}T${form.time}:00+05:30`) : null;
  const end =
    start && count
      ? new Date(start.getTime() + (count * Number(form.minutes || 0) + (count - 1) * Number(form.gap || 0)) * 60000)
      : null;
  const ids = waiting.filter((r) => picked.has(r.candidateId)).map((r) => r.candidateId);

  const schedule = async () => {
    const out = await run('bulk', 'schedule', { ids, start: start?.toISOString(), minutes: form.minutes, gap: form.gap }, `${ids.length} interview${ids.length === 1 ? '' : 's'} scheduled.`);
    if (out) setPicked(new Set());
  };

  return (
    <div className="adm-card">
      <div className="adm-card-head">
        <h3>Schedule interviews</h3>
      </div>
      <p className="adm-muted">
        Tick applicants below, pick when the first one starts, and they get back-to-back slots. Each
        student sees their time and a Join button in their Student Portal.
      </p>
      <div className="adm-fields adm-fields--4">
        <Field label="Date" type="date" required {...set('date')} />
        <Field label="First interview at (India time)" type="time" required {...set('time')} />
        <Field label="Minutes each" type="number" min="5" max="120" {...set('minutes')} />
        <Field label="Break between (minutes)" type="number" min="0" max="60" {...set('gap')} />
      </div>
      <div className="adm-iv-bulk">
        <label className="adm-check">
          <input
            type="checkbox"
            checked={waiting.length > 0 && picked.size === waiting.length}
            onChange={(e) => setPicked(new Set(e.target.checked ? waiting.map((r) => r.candidateId) : []))}
          />
          Select all {waiting.length}
        </label>
        <span className="adm-muted">
          {count
            ? `${count} chosen${end ? `, finishing about ${fmtTime(end.toISOString())}` : ''}`
            : 'Nobody chosen yet'}
        </span>
        <Button variant="primary" icon={CalendarClock} disabled={!count || !start || busy === 'bulk'} onClick={schedule}>
          Schedule {count || ''}
        </Button>
      </div>
    </div>
  );
}

function ResultsCard({ settings, ranked, run, busy }) {
  const [seats, setSeats] = useState(settings.ebSeats);
  useEffect(() => setSeats(settings.ebSeats), [settings.ebSeats]);
  const n = Math.max(1, Number(seats) || 1);
  const tie = ranked.length > n && ranked[n - 1].score === ranked[n].score;
  const published = settings.resultsPublished;

  return (
    <div className="adm-card">
      <div className="adm-card-head">
        <h3>Choose the Executive Board</h3>
      </div>
      <p className="adm-muted">
        Everyone is ranked by their average score out of 100 across all panel members who scored them.
        Pick the top seats in one click, then add or remove people by hand if you need to.
      </p>
      <div className="adm-iv-bulk">
        <label className="adm-iv-seats">
          <span className="adm-label">Seats</span>
          <input className="adm-input" type="number" min="1" max="200" value={seats} onChange={(e) => setSeats(e.target.value)} />
        </label>
        <Button
          variant="primary"
          icon={Trophy}
          disabled={!ranked.length || busy === 'top'}
          onClick={() =>
            window.confirm(`Mark the top ${n} as the Executive Board and everyone else who was scored as not selected? Hand-made changes to these people are replaced.`) &&
            run('top', 'select-top', { seats: n }, (d) => `${d.selected} selected for the Executive Board.`)
          }
        >
          Select top {n}
        </Button>
      </div>
      {tie && (
        <p className="adm-warn">
          Rank {n} and rank {n + 1} have the same score ({ranked[n].score}). Decide between them by hand.
        </p>
      )}
      <div className={`adm-iv-publish ${published ? 'is-on' : ''}`}>
        <div>
          <strong>{published ? 'Results are visible to students' : 'Results are hidden from students'}</strong>
          <div className="adm-muted">
            {published
              ? 'Selected students see it in their portal and can buy from the IETE Vault.'
              : 'Nobody sees the result, and nobody can buy from the IETE Vault, until you publish.'}
          </div>
        </div>
        <Button
          variant={published ? 'secondary' : 'success'}
          icon={published ? EyeOff : Eye}
          disabled={busy === 'publish'}
          onClick={() =>
            (published || window.confirm('Publish the results? Selected students will see it in their portal and the IETE Vault opens to them.')) &&
            run('publish', 'settings', { settings: { resultsPublished: !published } }, published ? 'Results hidden again.' : 'Results published.')
          }
        >
          {published ? 'Hide results' : 'Publish results'}
        </Button>
      </div>
    </div>
  );
}

function AddMember({ run, busy, onDone }) {
  const [form, setForm] = useState({ name: '', rollNo: '', email: '', ebRole: '' });
  const set = (key) => ({ value: form[key], onChange: (v) => setForm({ ...form, [key]: v }) });
  const save = async (e) => {
    e.preventDefault();
    const out = await run('add', 'add-eb', form, `${form.name} added to the Executive Board.`);
    if (out) onDone();
  };
  return (
    <form className="adm-card" onSubmit={save}>
      <div className="adm-card-head">
        <h3>Add an Executive Board member by hand</h3>
        <Button size="icon" icon={X} onClick={onDone} aria-label="Close" title="Close" />
      </div>
      <p className="adm-muted">
        For someone who did not apply through this website. They must sign in with this email to buy from the Vault.
      </p>
      <div className="adm-fields">
        <Field label="Name" required {...set('name')} />
        <Field label="Roll number" {...set('rollNo')} />
        <Field label="Email they sign in with" type="email" required {...set('email')} />
        <Field label="Post" placeholder="e.g. Treasurer" {...set('ebRole')} />
      </div>
      <FormActions onCancel={onDone}>
        <Button type="submit" variant="primary" disabled={busy === 'add'}>Add to Executive Board</Button>
      </FormActions>
    </form>
  );
}

/* ---------------------------------------------------------------- screen */

const VIEWS = [
  { id: 'waiting', label: 'To schedule' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'interviewed', label: 'Interviewed' },
  { id: 'ranking', label: 'Ranking' },
  { id: 'eb', label: 'Executive Board' },
  { id: 'skipped', label: 'Skipped' },
];

const inView = (id) => (r) => {
  if (id === 'waiting') return !r.slotAt && !r.status;
  if (id === 'scheduled') return r.status === 'scheduled';
  if (id === 'interviewed') return r.status === 'done' || r.status === 'no_show';
  if (id === 'ranking') return Boolean(r.rank);
  if (id === 'eb') return r.ebStatus === 'selected';
  if (id === 'skipped') return r.status === 'skipped' && r.source !== 'manual';
  return true;
};

const bySlot = (a, b) => String(a.slotAt || '9').localeCompare(String(b.slotAt || '9'));

export function InterviewsAdmin({ showToast }) {
  const { board, loading, error, busy, reload, run } = useBoard(showToast);
  const [view, setView] = useState('waiting');
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const [panel, setPanel] = useState({ id: '', kind: '' });
  const [showSettings, setShowSettings] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [interviewer, setInterviewerState] = useState(() => {
    try {
      return localStorage.getItem('cbit_iete_interviewer') || '';
    } catch {
      return '';
    }
  });
  const setInterviewer = (v) => {
    setInterviewerState(v);
    try {
      localStorage.setItem('cbit_iete_interviewer', v);
    } catch {
      // private mode: the name is just not remembered
    }
  };

  const candidates = useMemo(() => board?.candidates || [], [board]);
  const settings = board?.settings;
  const ranked = useMemo(() => candidates.filter((r) => r.rank).sort((a, b) => a.rank - b.rank), [candidates]);

  if (!board) {
    return (
      <>
        <PageHeader title="Interviews & Executive Board" />
        {error ? (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
        ) : (
          <div className="adm-list adm-empty">{loading ? 'Loading...' : 'Nothing here yet.'}</div>
        )}
      </>
    );
  }

  const tabs = VIEWS.map((t) => ({ ...t, count: candidates.filter(inView(t.id)).length })).filter(
    (t) => t.id !== 'skipped' || t.count > 0
  );
  const q = search.trim().toLowerCase();
  let visible = candidates.filter(
    (r) =>
      inView(view)(r) &&
      (!q ||
        [r.customer?.name, r.customer?.rollNo, r.customer?.email, r.customer?.phone, r.ebRole]
          .join(' ')
          .toLowerCase()
          .includes(q))
  );
  visible = view === 'ranking' ? visible.sort((a, b) => a.rank - b.rank) : visible.sort(bySlot);
  const waiting = candidates.filter(inView('waiting'));
  const toEmail = candidates.filter((r) => r.status === 'scheduled' && r.slotAt && !r.notifiedAt);
  const seats = settings.ebSeats;

  const toggle = (id, kind) => setPanel((p) => (p.id === id && p.kind === kind ? { id: '', kind: '' } : { id, kind }));
  const openCall = (r) => {
    window.open(withName(r.callLink, interviewer.trim() ? `${interviewer.trim()} · IETE Panel` : 'IETE Interview Panel'), '_blank', 'noopener');
    setPanel({ id: r.candidateId, kind: 'score' });
  };

  const exportCsv = () => {
    const rows = [['Name', 'Roll No', 'Email', 'Phone', 'Year', 'Branch', 'Interview time (IST)', 'Status', 'Score /100', 'Rank', 'Executive Board', 'Post', 'Panel scores']];
    [...candidates].sort(bySlot).forEach((r) =>
      rows.push([
        r.customer?.name,
        r.customer?.rollNo,
        r.customer?.email,
        r.customer?.phone,
        r.customer?.year,
        r.customer?.branch,
        fmtSlot(r.slotAt),
        STATUS[r.status]?.label || 'Not scheduled',
        r.score ?? '',
        r.rank ?? '',
        r.ebStatus === 'selected' ? 'Selected' : r.ebStatus === 'not_selected' ? 'Not selected' : '',
        r.ebRole,
        Object.values(r.scores || {})
          .map((s) => `${s.by}: ${settings.criteria.reduce((t, c) => t + (Number(s.marks?.[c.id]) || 0), 0)}`)
          .join('; '),
      ])
    );
    downloadTextFile(`cbit-iete-interviews-${settings.round}.csv`, toCsv(rows), 'text/csv;charset=utf-8');
  };

  return (
    <>
      <PageHeader
        title="Interviews & Executive Board"
        text={`Round ${settings.round}: interview every membership applicant over a live video call, score them, and choose the top ${seats} as the Executive Board. Only the Executive Board can buy from the IETE Vault.`}
      >
        <Button icon={RefreshCw} spin={loading} onClick={reload}>Refresh</Button>
        <Button icon={Download} onClick={exportCsv}>Export CSV</Button>
        <Button icon={Settings2} onClick={() => setShowSettings((v) => !v)}>Round settings</Button>
      </PageHeader>

      {showSettings && (
        <RoundSettings key={JSON.stringify(settings)} settings={settings} run={run} busy={busy} onClose={() => setShowSettings(false)} />
      )}

      <Tabs items={tabs} value={view} onChange={(v) => { setView(v); setPanel({ id: '', kind: '' }); }} label="Interview stage" />

      {view === 'waiting' && waiting.length > 0 && (
        <BulkScheduler settings={settings} picked={picked} setPicked={setPicked} waiting={waiting} run={run} busy={busy} />
      )}

      {view === 'scheduled' && (
        <div className="adm-card adm-iv-note">
          <div>
            <strong>How a live interview works</strong>
            <div className="adm-muted">
              Press <strong>Join call</strong> at the student's time: the video room opens in a new tab and the
              score sheet opens here, so you can mark while you talk. The first time, the video room may ask one
              panel member to sign in (Google or GitHub) to start the meeting; the student waits until then.
            </div>
          </div>
          <Button
            icon={Send}
            disabled={!toEmail.length || busy === 'notify' || !board.email}
            title={board.email ? '' : 'Email is not set up on the server'}
            onClick={() =>
              window.confirm(`Email the interview time to ${toEmail.length} student${toEmail.length === 1 ? '' : 's'}?`) &&
              run('notify', 'notify', {}, (d) => `Invitation emailed to ${d.sent} student${d.sent === 1 ? '' : 's'}.`)
            }
          >
            Email times ({toEmail.length})
          </Button>
        </div>
      )}

      {(view === 'ranking' || view === 'eb') && <ResultsCard settings={settings} ranked={ranked} run={run} busy={busy} />}

      {view === 'eb' &&
        (showAdd ? (
          <AddMember run={run} busy={busy} onDone={() => setShowAdd(false)} />
        ) : (
          <div>
            <Button icon={UserPlus} onClick={() => setShowAdd(true)}>Add a member by hand</Button>
          </div>
        ))}

      <SearchBar value={search} onChange={setSearch} placeholder="Search by name, roll number, email or post" />

      {visible.length === 0 ? (
        <div className="adm-list adm-empty">
          {view === 'waiting'
            ? candidates.length
              ? 'Everyone has a time. See the Scheduled tab.'
              : 'No membership applications in this round yet.'
            : view === 'ranking'
              ? 'Nobody has been scored yet.'
              : 'Nobody here yet.'}
        </div>
      ) : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <colgroup>
              <col className="adm-col-id" />
              <col />
              <col className="adm-col-status" />
              <col className="adm-col-actions" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">{view === 'ranking' ? 'Rank' : 'Interview'}</th>
                <th scope="col">Applicant</th>
                <th scope="col">Result</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const c = r.customer || {};
                const st = STATUS[r.status];
                const isBusy = busy === r.candidateId;
                const open = panel.id === r.candidateId ? panel.kind : '';
                const cut = view === 'ranking' && r.rank === seats && visible.some((x) => x.rank === seats + 1);
                return (
                  <React.Fragment key={r.candidateId}>
                    <tr className={`adm-row ${cut ? 'adm-iv-cut' : ''}`}>
                      <td>
                        {view === 'ranking' ? (
                          <div className="adm-iv-rank">#{r.rank}</div>
                        ) : view === 'waiting' ? (
                          <label className="adm-check">
                            <input
                              type="checkbox"
                              checked={picked.has(r.candidateId)}
                              onChange={(e) => {
                                const next = new Set(picked);
                                if (e.target.checked) next.add(r.candidateId);
                                else next.delete(r.candidateId);
                                setPicked(next);
                              }}
                            />
                            Choose
                          </label>
                        ) : r.slotAt ? (
                          <>
                            <div className="adm-id">{fmtTime(r.slotAt)}</div>
                            <div className="adm-muted">{fmtSlot(r.slotAt).replace(/,?\s*\d{1,2}:\d{2}.*$/, '')}</div>
                            <div className="adm-muted">{r.minutes || settings.minutes} min</div>
                          </>
                        ) : (
                          <div className="adm-muted">{r.source === 'manual' ? 'Added by hand' : 'No time'}</div>
                        )}
                      </td>
                      <td>
                        <strong>{c.name || '—'}</strong>
                        <div>{[c.rollNo, c.year, c.branch, c.section && `Sec ${c.section}`].filter(Boolean).join(' · ')}</div>
                        <div className="adm-muted">{[c.email, c.phone].filter(Boolean).join(' · ')}</div>
                        {c.wing && <div className="adm-muted">Wing: {c.wing}</div>}
                        {r.ebRole && <div className="adm-ok">Post: {r.ebRole}</div>}
                        {r.callUrl && <div className="adm-muted">Uses its own meeting link</div>}
                      </td>
                      <td>
                        {r.score !== null && r.score !== undefined && (
                          <div className="adm-amount">
                            {r.score}<span className="adm-muted"> /100</span>
                          </div>
                        )}
                        <div className="adm-badges">
                          {st && <Badge tone={st.tone} icon={st.icon}>{st.label}</Badge>}
                          {Object.keys(r.scores || {}).length > 0 && (
                            <Badge icon={Star}>{Object.keys(r.scores).length} scored</Badge>
                          )}
                          {r.ebStatus === 'selected' && <Badge tone="ok" icon={Award}>Executive Board</Badge>}
                          {r.ebStatus === 'not_selected' && <Badge>Not selected</Badge>}
                          {r.notifiedAt && r.status === 'scheduled' && <Badge icon={Send}>Emailed</Badge>}
                        </div>
                      </td>
                      <td>
                        <Actions stack>
                          {r.status === 'scheduled' && (
                            <Button size="sm" variant="primary" icon={Video} onClick={() => openCall(r)}>
                              Join call
                            </Button>
                          )}
                          {(r.status === 'scheduled' || r.status === 'done' || r.status === 'no_show' || r.rank) && (
                            <Button size="sm" icon={Star} onClick={() => toggle(r.candidateId, 'score')} aria-expanded={open === 'score'}>
                              {open === 'score' ? 'Close score sheet' : 'Score'}
                            </Button>
                          )}
                          {r.source !== 'manual' && (view === 'waiting' || view === 'scheduled' || view === 'interviewed' || view === 'skipped') && (
                            <Button size="sm" icon={Clock} onClick={() => toggle(r.candidateId, 'time')} aria-expanded={open === 'time'}>
                              {r.slotAt ? 'Change time' : 'Set time'}
                            </Button>
                          )}
                          {r.status === 'scheduled' && (
                            <Button
                              size="sm"
                              icon={UserX}
                              disabled={isBusy}
                              onClick={() => run(r.candidateId, 'update', { id: r.candidateId, patch: { status: 'no_show' } }, `${c.name} marked as not joined.`)}
                            >
                              Did not join
                            </Button>
                          )}
                          {r.status === 'scheduled' && board.email && (
                            <Button
                              size="sm"
                              icon={Send}
                              disabled={isBusy}
                              onClick={() => run(r.candidateId, 'notify', { ids: [r.candidateId] }, (d) => (d.sent ? `Time emailed to ${c.name}.` : 'The email could not be sent.'))}
                            >
                              {r.notifiedAt ? 'Email again' : 'Email time'}
                            </Button>
                          )}
                          {view === 'waiting' && (
                            <Button
                              size="sm"
                              icon={X}
                              disabled={isBusy}
                              onClick={() => run(r.candidateId, 'update', { id: r.candidateId, patch: { status: 'skipped' } }, `${c.name} skipped. Find them under Skipped.`)}
                            >
                              Skip
                            </Button>
                          )}
                          {view === 'skipped' && (
                            <Button
                              size="sm"
                              icon={Undo2}
                              disabled={isBusy}
                              onClick={() => run(r.candidateId, 'update', { id: r.candidateId, patch: { status: r.slotAt ? 'scheduled' : '' } }, `${c.name} is back on the list.`)}
                            >
                              Bring back
                            </Button>
                          )}
                          {(view === 'ranking' || view === 'eb') &&
                            (r.ebStatus === 'selected' ? (
                              <>
                                <Button size="sm" icon={Award} onClick={() => toggle(r.candidateId, 'role')} aria-expanded={open === 'role'}>
                                  {r.ebRole ? 'Change post' : 'Set post'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="danger"
                                  icon={UserMinus}
                                  disabled={isBusy}
                                  onClick={() =>
                                    window.confirm(`Remove ${c.name} from the Executive Board?`) &&
                                    run(r.candidateId, 'update', { id: r.candidateId, patch: { ebStatus: r.source === 'manual' ? '' : 'not_selected' } }, `${c.name} removed from the Executive Board.`)
                                  }
                                >
                                  Remove from EB
                                </Button>
                              </>
                            ) : (
                              <Button
                                size="sm"
                                variant="success"
                                icon={UserPlus}
                                disabled={isBusy}
                                onClick={() => run(r.candidateId, 'update', { id: r.candidateId, patch: { ebStatus: 'selected' } }, `${c.name} added to the Executive Board.`)}
                              >
                                Make EB
                              </Button>
                            ))}
                        </Actions>
                      </td>
                    </tr>
                    {open && (
                      <tr className="adm-panel-row">
                        <td colSpan={4}>
                          <div className="adm-panel">
                            <h3>
                              {open === 'score'
                                ? `Score sheet: ${c.name}`
                                : open === 'time'
                                  ? `Interview time: ${c.name}`
                                  : `Executive Board post: ${c.name}`}
                            </h3>
                            {open === 'score' && (
                              <ScoreSheet
                                row={r}
                                settings={settings}
                                interviewer={interviewer}
                                setInterviewer={setInterviewer}
                                run={run}
                                busy={busy}
                              />
                            )}
                            {open === 'time' && (
                              <SlotEditor row={r} settings={settings} run={run} busy={busy} onDone={() => setPanel({ id: '', kind: '' })} />
                            )}
                            {open === 'role' && (
                              <RoleEditor row={r} run={run} busy={busy} onDone={() => setPanel({ id: '', kind: '' })} />
                            )}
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

