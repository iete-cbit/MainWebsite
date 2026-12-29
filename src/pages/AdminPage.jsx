import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, Award, Calendar, CalendarPlus, CheckCircle2, ChevronDown, ClipboardList, CloudUpload, Contact, Cpu, CreditCard,
  Database, ExternalLink, Eye, EyeOff, FileText, History, Hourglass, IdCard, ImagePlus, Images, Inbox, KeyRound,
  Flag, LayoutDashboard, Loader2, LogOut, Megaphone, Menu, MessageCircle, Package, PanelsTopLeft, QrCode, Settings, ShoppingBag,
  Sparkles, Star, Undo2, UserRoundCheck, Users, Video, Wallet,
} from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { api } from '../utils/api';
import { sharedWords } from '../utils/siteText';
import AlbumsAdmin from '../components/admin/AlbumsAdmin';
import { ChatsAdmin } from '../components/admin/ChatsAdmin';
import FindAnything from '../components/admin/FindAnything';
import PagesAdmin from '../components/admin/PagesAdmin';
import { QrCodesAdmin } from '../components/admin/QrCodes';
import { HistoryAdmin, LibraryAdmin, MenuAdmin, SiteDetailsAdmin } from '../components/admin/SiteAdmin';
import { EventsAdmin, MerchAdmin } from '../components/admin/AdminCatalogEditors';
import { ActiveMembersAdmin } from '../components/admin/AdminActiveMembers';
import { ApplicationsAdmin } from '../components/admin/AdminApplications';
import { FeedbackAdmin } from '../components/admin/AdminFeedback';
import { MeetingsAdmin } from '../components/admin/AdminMeetings';
import { RecruitmentAdmin } from '../components/admin/AdminRecruitment';
import {
  WingsAdmin,
  DirectoryAdmin,
  MembershipAdmin,
  AnnouncementsAdmin,
  DhyuthiAdmin,
} from '../components/admin/AdminCommunityEditors';
import {
  OrdersAdmin,
  RegistrationsAdmin,
  isPaid,
} from '../components/admin/AdminRecords';
import { InboxAdmin } from '../components/admin/AdminInbox';
import { Button, Field, FormActions, PageHeader } from '../components/admin/AdminUI';
import { leaveOk } from '../components/admin/unsaved';

function PasswordInput(props) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-field">
      <input {...props} type={visible ? 'text' : 'password'} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
        className="password-toggle"
      >
        {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ Login */

function LoginScreen({ onLoggedIn }) {
  const [mode, setMode] = useState('login'); // 'login' | 'request' | 'verify'
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submitLogin = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('/api/admin?action=login', { method: 'POST', body: { password } });
      onLoggedIn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRequestCode = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api('/api/admin?action=request-reset', { method: 'POST' });
      setSentTo(res.sentTo || 'the club email');
      setNotice(
        res.devMode
          ? 'Reset code logged in the local dev server terminal.'
          : `We sent a 6-digit reset code to ${res.sentTo || 'the club email'}.`
      );
      setMode('verify');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setBusy(true);
    try {
      await api('/api/admin?action=reset-password', {
        method: 'POST',
        body: { code: resetCode.trim(), newPassword },
      });
      onLoggedIn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-iete-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-iete-100 shadow-xl overflow-hidden">
        <div className="bg-iete-600 text-white p-6 flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-white p-1.5 flex items-center justify-center shrink-0">
            <img src="/IETE_Logo.png" alt="" className="w-full h-full object-contain" />
          </div>
          <div>
            <span className="text-[10px] font-mono-tech uppercase tracking-wider text-iete-100">
              CBIT IETE · Coordinators only
            </span>
            <h1 className="font-display font-bold text-xl">
              {mode === 'login' ? 'Admin Panel Login' : 'Reset Admin Password'}
            </h1>
          </div>
        </div>

        {mode === 'login' && (
          <form onSubmit={submitLogin} className="p-6 space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Manage orders, members, fest registrations and messages, and edit everything on the
              website.
            </p>
            {notice && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
                {notice}
              </div>
            )}
            {error && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {error}
              </div>
            )}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="admin-password" className="block text-xs font-semibold text-slate-700">
                  Admin password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setMode('request');
                    setError('');
                    setNotice('');
                  }}
                  className="text-xs font-semibold text-iete-600 hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <PasswordInput
                id="admin-password"
                required
                autoComplete="current-password"
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-iete-600 hover:bg-iete-700 disabled:opacity-70 text-white font-semibold text-sm cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {busy ? 'Signing in...' : 'Sign in'}
            </button>
            <div className="text-center pt-1">
              <Link to="/" className="text-xs text-slate-500 hover:text-iete-600">
                ← Back to CBIT IETE Website
              </Link>
            </div>
          </form>
        )}

        {mode === 'request' && (
          <form onSubmit={handleRequestCode} className="p-6 space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              We&apos;ll send a 6-digit one-time reset code to the club&apos;s official email address.
            </p>
            {error && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-iete-600 hover:bg-iete-700 disabled:opacity-70 text-white font-semibold text-sm cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {busy ? 'Sending code...' : 'Send reset code'}
            </button>
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className="text-xs text-slate-500 hover:text-iete-600 cursor-pointer"
              >
                ← Back to login
              </button>
            </div>
          </form>
        )}

        {mode === 'verify' && (
          <form onSubmit={handleResetPassword} className="p-6 space-y-4">
            {notice && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
                {notice}
              </div>
            )}
            {error && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {error}
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                6-digit reset code {sentTo ? `(${sentTo})` : ''}
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                placeholder="123456"
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-full px-3.5 py-2.5 text-sm font-mono-tech tracking-widest border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                New password (min 8 characters)
              </label>
              <PasswordInput
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Confirm new password
              </label>
              <PasswordInput
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-iete-600 hover:bg-iete-700 disabled:opacity-70 text-white font-semibold text-sm cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {busy ? 'Resetting password...' : 'Reset password & sign in'}
            </button>
            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={handleRequestCode}
                disabled={busy}
                className="text-iete-600 font-semibold hover:underline cursor-pointer"
              >
                Resend code
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setNotice('');
                }}
                className="text-slate-500 hover:text-iete-600 cursor-pointer"
              >
                ← Back to login
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Status notices */

/** The Dashboard lists every notice; other screens only show problems that stop things working. */
function SystemNotices({ session, errorsOnly }) {
  const notes = [];
  if (session.storage === 'none') {
    notes.push({
      tone: 'error',
      icon: Database,
      text: 'No database is connected, so orders, registrations and publishing will fail. Add SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY (recommended) or Upstash Redis KV vars in your hosting settings (Render), then redeploy.',
    });
  }
  if (session.storage === 'redis') {
    notes.push({
      tone: 'info',
      icon: Database,
      text: 'Running on Upstash Redis (fine for small–medium traffic). For unlimited image growth and indexed SQL scaling, add Supabase Postgres + Storage (see supabase/schema.sql).',
    });
  }
  if (session.storage === 'file') {
    notes.push({
      tone: 'info',
      icon: Database,
      text: 'Local testing: data is saved in .data/store.json on this computer.',
    });
  }
  if (session.payments === 'live' && session.webhook === false) {
    notes.push({
      tone: 'warn',
      icon: Wallet,
      text: 'Razorpay webhook is not configured yet. Add RAZORPAY_WEBHOOK_SECRET in your hosting settings (Render) and point a Razorpay webhook to /api/razorpay-webhook (payment.captured, order.paid) so dropped-network payments confirm automatically.',
    });
  }
  if (session.payments === 'disabled') {
    notes.push({
      tone: 'warn',
      icon: Wallet,
      text: 'Online payments are OFF on the live site because Razorpay keys are not set. Free fest registrations still work, and the membership form is closed so no Aadhaar photos are collected. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in your hosting settings (Render) to switch payments on.',
    });
  }
  if (session.payments === 'simulator') {
    notes.push({
      tone: 'info',
      icon: Wallet,
      text: 'Payments are in test mode (no Razorpay keys). Checkouts use a fake payment screen and are marked “Test payment”.',
    });
  }
  const visible = errorsOnly ? notes.filter((n) => n.tone === 'error') : notes;
  if (!visible.length) return null;
  const tones = {
    error: 'bg-red-50 border-red-200 text-red-800',
    warn: 'bg-amber-50 border-amber-200 text-amber-900',
    info: 'bg-white border-iete-200 text-slate-700',
  };
  return (
    <div className="space-y-2">
      {visible.map((n, i) => {
        const Icon = n.icon;
        return (
          <div key={i} className={`flex gap-2.5 p-3 rounded-xl border text-xs leading-relaxed ${tones[n.tone]}`}>
            <Icon className="w-4 h-4 shrink-0 mt-0.5" /> <span>{n.text}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ Overview */

function useOverviewStats() {
  const [stats, setStats] = useState(null);
  const load = useCallback(async () => {
    try {
      const kinds = ['merch', 'membership', 'fest', 'message', 'profile'];
      const [chats, board, ...lists] = await Promise.all([
        api('/api/chat?action=admin'),
        api('/api/admin?action=interviews'),
        ...kinds.map((k) => api(`/api/admin?action=records&kind=${k}`).then((d) => d.records)),
      ]);
      const [merch, members, fest, messages, profiles] = lists;
      const real = (r) => isPaid(r) && r.paymentMode !== 'simulator';
      setStats({
        revenue: [...merch, ...members, ...fest].filter(real).reduce((s, r) => s + (r.amount || 0), 0),
        toHandOver: merch.filter((r) => isPaid(r) && r.fulfilment !== 'collected').length,
        orders: merch.filter(isPaid).length,
        applied: members.filter((r) => isPaid(r) && (r.hqStatus || 'applied') === 'applied').length,
        inProcess: members.filter((r) => isPaid(r) && r.hqStatus === 'in_process').length,
        active: members.filter((r) => isPaid(r) && r.hqStatus === 'accepted').length,
        toSchedule: board.candidates.filter((r) => r.recruitment && !r.slotAt && !r.status).length,
        registrations: fest.filter((r) => isPaid(r) && r.source !== 'seat').length,
        pending: [...merch, ...members, ...fest].filter((r) => r.status === 'pending').length,
        inbox: messages.filter((m) => m.status === 'new').length + profiles.filter((p) => p.status === 'pending').length,
        reports: chats.openReports,
      });
    } catch {
      setStats(null);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  return stats;
}

const TASKS = [
  { label: 'Add event photos', icon: ImagePlus, place: { tab: 'albums', item: 'new' } },
  { label: 'Add an event', icon: CalendarPlus, place: { tab: 'events', new: '1' } },
  { label: 'Post an announcement', icon: Megaphone, place: { tab: 'announcements', new: '1' } },
  { label: 'Change a page', icon: FileText, place: { tab: 'pages' } },
];

/** Numbers of the dashboard. Each opens its section. */
function StatCards({ items, setPlace }) {
  return (
    <div className="adm-stats">
      {items.map(({ label, val, tab, view, icon: Icon, highlight }) => (
        <button key={label} type="button" onClick={() => setPlace({ tab, ...(view ? { view } : {}) })} className={`adm-stat${highlight ? ' is-new' : ''}`}>
          <Icon aria-hidden="true" />
          <strong>{val ?? '–'}</strong>
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

function Overview({ setPlace }) {
  const { published } = useSiteData();
  const stats = useOverviewStats();

  const todo = [
    { label: 'Merch to hand over', val: stats?.toHandOver, tab: 'orders', icon: Package, highlight: stats?.toHandOver > 0 },
    { label: 'New in the inbox', val: stats?.inbox, tab: 'inbox', icon: Inbox, highlight: stats?.inbox > 0 },
    { label: 'Reported chats', val: stats?.reports, tab: 'chats', view: 'reports', icon: Flag, highlight: stats?.reports > 0 },
    { label: 'New membership applications', val: stats?.applied, tab: 'members', view: 'applied', icon: UserRoundCheck, highlight: stats?.applied > 0 },
    { label: 'EB candidates to schedule', val: stats?.toSchedule, tab: 'recruitment', view: 'times', icon: Award, highlight: stats?.toSchedule > 0 },
  ];
  const numbers = [
    { label: 'Memberships in process', val: stats?.inProcess, tab: 'members', view: 'in_process', icon: Hourglass },
    { label: 'Active members', val: stats?.active, tab: 'active-members', icon: Users },
    { label: 'Fest registrations', val: stats?.registrations, tab: 'registrations', icon: ClipboardList },
    { label: 'Merch orders', val: stats?.orders, tab: 'orders', icon: ShoppingBag },
  ];

  return (
    <>
      <PageHeader
        title="Dashboard"
        text={
          published.updatedAt
            ? `Website last changed on ${new Date(published.updatedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}.`
            : 'The website is showing its starting content.'
        }
      />

      <section className="adm-card">
        <div className="adm-card-head"><h3>What do you want to do?</h3></div>
        <div className="adm-tasks">
          {TASKS.map(({ label, icon: Icon, place }) => (
            <button key={label} type="button" className="adm-task" onClick={() => setPlace(place)}>
              <Icon aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        <FindAnything setPlace={setPlace} />
      </section>

      <h3 className="adm-section-title is-plain">Waiting for you</h3>
      <StatCards items={todo} setPlace={setPlace} />
      <h3 className="adm-section-title is-plain">Numbers</h3>
      <StatCards items={numbers} setPlace={setPlace} />
      {stats && (
        <p className="adm-muted">
          ₹{stats.revenue.toLocaleString('en-IN')} collected online so far, without test payments
          {stats.pending ? `. ${stats.pending} checkout${stats.pending === 1 ? ' is' : 's are'} still waiting for payment` : ''}.
        </p>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ Security */

function SecurityAdmin({ session, setSession, showToast }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api('/api/admin?action=change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setSession((prev) => ({
        ...prev,
        passwordSource: res.passwordSource || 'custom',
        passwordUpdatedAt: res.passwordUpdatedAt || new Date().toISOString(),
      }));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Admin password updated. Other signed-in devices have been logged out.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Change password"
        text="Use at least 8 characters. Other devices signed in to the admin panel will be logged out."
      />
      <form onSubmit={handleSubmit} className="adm-card max-w-xl">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {error}
          </div>
        )}
        <Field label="Current password">
          <PasswordInput
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="adm-input"
          />
        </Field>
        <Field label="New password">
          <PasswordInput
            required
            minLength={8}
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="adm-input"
          />
        </Field>
        <Field label="Confirm new password">
          <PasswordInput
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="adm-input"
          />
        </Field>
        <FormActions>
          <Button type="submit" variant="primary" disabled={busy} icon={busy ? Loader2 : undefined} spin={busy}>
            {busy ? 'Updating password...' : 'Update password'}
          </Button>
        </FormActions>
      </form>
    </>
  );
}

/* ------------------------------------------------------------------ Page */

const NAV = [
  { items: [{ id: 'overview', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    group: 'Website',
    items: [
      { id: 'pages', label: 'Pages', icon: FileText },
      { id: 'albums', label: 'Photo albums', icon: Images },
      { id: 'announcements', label: 'Announcements', icon: Megaphone },
      { id: 'menu', label: 'Menu and footer', icon: PanelsTopLeft },
      { id: 'site', label: 'Site details', icon: Settings },
    ],
  },
  {
    group: 'Lists',
    items: [
      { id: 'events', label: 'Events', icon: Calendar },
      { id: 'dhyuthi', label: 'DHYUTHI fest', icon: Sparkles },
      { id: 'wings', label: 'Project wings', icon: Cpu },
      { id: 'directory', label: 'People', icon: Contact },
      { id: 'membership', label: 'Membership', icon: CreditCard },
      { id: 'merch', label: 'Vault: Merch', icon: ShoppingBag },
      { id: 'vault-ids', label: 'Vault: IDs', icon: IdCard },
    ],
  },
  {
    group: 'Students',
    items: [
      { id: 'members', label: 'Membership applications', icon: UserRoundCheck },
      { id: 'active-members', label: 'Active members', icon: Users },
      { id: 'recruitment', label: 'EB recruitment', icon: Award },
      { id: 'registrations', label: 'Fest registrations', icon: ClipboardList },
      { id: 'feedback', label: 'Event feedback', icon: Star },
      { id: 'orders', label: 'Vault orders', icon: Package },
      { id: 'chats', label: 'Chats', icon: MessageCircle },
      { id: 'inbox', label: 'Inbox', icon: Inbox },
    ],
  },
  {
    group: 'Core Committee',
    items: [{ id: 'meetings', label: 'Meetings', icon: Video }],
  },
  {
    group: 'Tools',
    items: [
      { id: 'qr', label: 'QR codes', icon: QrCode },
      { id: 'library', label: 'Photo library', icon: ImagePlus },
      { id: 'history', label: 'History and backup', icon: History },
      { id: 'security', label: 'Change password', icon: KeyRound },
    ],
  },
];
const TABS = NAV.flatMap((g) => g.items);

/* The open screen is kept in the address (/admin?tab=pages&page=home), so refresh and Back work. */
const placeFrom = (search) => {
  const place = Object.fromEntries(new URLSearchParams(search));
  return TABS.some((t) => t.id === place.tab) ? place : { tab: 'overview' };
};
const addressOf = ({ tab, ...rest }) => (tab === 'overview' ? '/admin' : `/admin?${new URLSearchParams({ tab, ...rest })}`);

const SCREENS = {
  overview: Overview,
  pages: PagesAdmin,
  albums: AlbumsAdmin,
  announcements: AnnouncementsAdmin,
  menu: MenuAdmin,
  site: SiteDetailsAdmin,
  events: EventsAdmin,
  dhyuthi: DhyuthiAdmin,
  wings: WingsAdmin,
  directory: DirectoryAdmin,
  membership: MembershipAdmin,
  merch: (props) => <MerchAdmin {...props} section="merchProducts" />,
  'vault-ids': (props) => <MerchAdmin {...props} section="vaultIds" />,
  members: ApplicationsAdmin,
  'active-members': ActiveMembersAdmin,
  recruitment: RecruitmentAdmin,
  registrations: RegistrationsAdmin,
  feedback: FeedbackAdmin,
  orders: OrdersAdmin,
  chats: ChatsAdmin,
  inbox: InboxAdmin,
  meetings: MeetingsAdmin,
  qr: QrCodesAdmin,
  library: LibraryAdmin,
  history: HistoryAdmin,
  security: SecurityAdmin,
};

function SaveStatus() {
  const { saveState, discardChanges, retrySave } = useSiteData();
  const { status, message } = saveState;
  if (status === 'error') {
    return (
      <div className="adm-status is-draft">
        <div className="adm-bar">
          <div className="adm-status-text" role="alert">
            <AlertTriangle className="text-iete-300" aria-hidden="true" />
            <span><strong>Not saved:</strong> {message}</span>
          </div>
          <div className="adm-bar-actions">
            <Button
              variant="glass"
              icon={Undo2}
              onClick={() => window.confirm('Drop the changes that were not saved?') && discardChanges()}
            >
              Drop changes
            </Button>
            <Button variant="white" icon={CloudUpload} onClick={retrySave}>Try again</Button>
          </div>
        </div>
      </div>
    );
  }
  const saving = status === 'saving';
  const Icon = saving ? Loader2 : CheckCircle2;
  return (
    <div className="adm-status">
      <div className="adm-bar">
        <div className="adm-status-text" role="status">
          <Icon className={saving ? 'animate-spin text-iete-600' : 'text-emerald-600'} aria-hidden="true" />
          <span>
            {saving ? message : status === 'saved' ? <><strong>Saved.</strong> The change is live on the website.</> : 'Changes go live as soon as you press Save.'}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function AdminPage() {
  const { siteData, reloadPublished } = useSiteData();
  const nameOfTab = ({ id, label }) => (id === 'dhyuthi' ? `${sharedWords(siteData).fest} fest` : label);
  const { search } = useLocation();
  const navigate = useNavigate();
  const [session, setSession] = useState(null);
  const [place, setShownPlace] = useState(() => placeFrom(search));
  const [visit, setVisit] = useState(0); // opening a screen again from the menu starts it afresh
  const [menuOpen, setMenuOpen] = useState(false); // phones and tablets only
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  /** Opens a screen. ask: first check with the admin if a form has changes that are not saved. */
  const setPlace = useCallback(
    (next, ask) => {
      if (ask && !leaveOk()) return false;
      setShownPlace(next);
      navigate(addressOf(next));
      return true;
    },
    [navigate]
  );
  const openFromMenu = (tab) => {
    if (!setPlace({ tab }, true)) return;
    setVisit((n) => n + 1);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  };

  // Back and Forward in the browser
  useEffect(() => {
    const wanted = placeFrom(search);
    if (addressOf(wanted) === addressOf(place)) return;
    if (leaveOk()) setShownPlace(wanted);
    else navigate(addressOf(place));
    // Only a new address matters here; `place` changes together with it
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  const showToast = useCallback((msg, tone = 'ok') => {
    clearTimeout(toastTimer.current);
    setToast({ msg, tone });
    toastTimer.current = setTimeout(() => setToast(null), tone === 'error' ? 6000 : 3500);
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const next = await api('/api/admin?action=session');
      // Student-only fest details are sent to signed-in admins only, so fetch them before any editing.
      if (next.authed) await reloadPublished();
      setSession(next);
    } catch (err) {
      setSession({ authed: false, error: err.message });
    }
  }, [reloadPublished]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const handleLogout = async () => {
    if (!leaveOk()) return;
    await api('/api/admin?action=logout', { method: 'POST' }).catch(() => {});
    setSession((s) => ({ ...s, authed: false }));
    reloadPublished();
  };

  if (!session) {
    return <div className="py-24 text-center text-sm text-slate-500">Loading admin panel...</div>;
  }
  if (!session.authed) {
    return <LoginScreen onLoggedIn={loadSession} />;
  }

  const Screen = SCREENS[place.tab];

  return (
    <div className="adm-page">
      <header className="adm-top">
        <div className="adm-bar">
          <h1>CBIT IETE Admin</h1>
          <div className="adm-bar-actions">
            <a href="/" target="_blank" rel="noreferrer" className="adm-btn adm-btn--glass">
              <ExternalLink aria-hidden="true" /> View site
            </a>
            <Button variant="glass" icon={LogOut} onClick={handleLogout}>
              Log out
            </Button>
          </div>
        </div>
      </header>

      <SaveStatus />

      {toast && (
        <div role={toast.tone === 'error' ? 'alert' : 'status'} className={`adm-toast${toast.tone === 'error' ? ' is-bad' : ''}`}>
          {toast.tone === 'error' ? <AlertTriangle aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}
          {toast.msg}
        </div>
      )}

      <div className="adm-shell">
        <nav className={`adm-nav ${menuOpen ? 'is-open' : ''}`} aria-label="Admin menu">
          <button
            type="button"
            className="adm-nav-toggle"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <Menu aria-hidden="true" />
            <span>{nameOfTab(TABS.find((t) => t.id === place.tab))}</span>
            <ChevronDown aria-hidden="true" />
          </button>
          <div className="adm-nav-groups">
            {NAV.map((group) => (
              <div key={group.group || 'top'}>
                {group.group && <div className="adm-nav-title">{group.group}</div>}
                {group.items.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-current={place.tab === id ? 'page' : undefined}
                    onClick={() => openFromMenu(id)}
                    className={`adm-nav-item ${place.tab === id ? 'is-active' : ''}`}
                  >
                    <Icon aria-hidden="true" />
                    {nameOfTab({ id, label })}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </nav>

        <div id="admin-workspace" className="adm-main" key={`${place.tab}-${visit}`}>
          <SystemNotices session={session} errorsOnly={place.tab !== 'overview'} />
          <Screen place={place} setPlace={setPlace} showToast={showToast} session={session} setSession={setSession} />
        </div>
      </div>
    </div>
  );
}
