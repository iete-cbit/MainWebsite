import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard,
  Calendar,
  Ticket,
  ShoppingBag,
  Cpu,
  MessageCircle,
  CreditCard,
  Settings,
  Download,
  Upload,
  Lock,
  LogOut,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Package,
  Users,
  ClipboardList,
  Inbox,
  CloudUpload,
  Undo2,
  Loader2,
  Database,
  Wallet,
  Menu,
  ChevronDown,
  KeyRound,
  Eye,
  EyeOff,
  Megaphone,
  Sparkles,
  Video,
  IdCard,
} from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { api } from '../utils/api';
import { generateSiteDataModule, downloadTextFile } from '../utils/cmsExport';
import { EventsAdmin, FestAdmin, MerchAdmin } from '../components/admin/AdminCatalogEditors';
import { InterviewsAdmin } from '../components/admin/AdminInterviews';
import {
  WingsAdmin,
  DirectoryAdmin,
  MembershipAdmin,
  SiteSettingsAdmin,
  AnnouncementsAdmin,
  DhyuthiAdmin,
} from '../components/admin/AdminCommunityEditors';
import {
  OrdersAdmin,
  MembersAdmin,
  RegistrationsAdmin,
  InboxAdmin,
  isPaid,
} from '../components/admin/AdminRecords';
import { Button, Field, FileButton, FormActions, PageHeader } from '../components/admin/AdminUI';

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
      const lists = await Promise.all(
        kinds.map((k) => api(`/api/admin?action=records&kind=${k}`).then((d) => d.records))
      );
      const [merch, members, fest, messages, profiles] = lists;
      const real = (r) => isPaid(r) && r.paymentMode !== 'simulator';
      setStats({
        revenue: [...merch, ...members, ...fest].filter(real).reduce((s, r) => s + (r.amount || 0), 0),
        toHandOver: merch.filter((r) => isPaid(r) && r.fulfilment !== 'collected').length,
        orders: merch.filter(isPaid).length,
        members: members.filter(isPaid).length,
        registrations: fest.filter(isPaid).length,
        pending: [...merch, ...members, ...fest].filter((r) => r.status === 'pending').length,
        newMessages: messages.filter((m) => m.status === 'new').length,
        profileRequests: profiles.filter((p) => p.status === 'pending').length,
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

function Overview({ setActiveTab, showToast }) {
  const { siteData, published, saveState, replaceAllData } = useSiteData();
  const stats = useOverviewStats();

  const totalProjects = siteData.projectWings.reduce((s, w) => s + w.projects.length, 0);
  const totalEvents = siteData.eventDivisions.reduce((s, d) => s + d.events.length, 0);

  const handleImportJson = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        replaceAllData(JSON.parse(String(reader.result)));
        showToast('Backup imported and saved live to the website.');
      } catch {
        showToast('That file is not a valid JSON backup.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const activity = [
    { label: 'Merch to hand over', val: stats?.toHandOver, tab: 'orders', icon: Package, highlight: stats?.toHandOver > 0 },
    { label: 'New messages', val: stats?.newMessages, tab: 'inbox', icon: Inbox, highlight: stats?.newMessages > 0 },
    { label: 'Profile requests', val: stats?.profileRequests, tab: 'inbox', icon: MessageCircle, highlight: stats?.profileRequests > 0 },
    { label: 'ISF members', val: stats?.members, tab: 'members', icon: Users },
    { label: 'Fest registrations', val: stats?.registrations, tab: 'registrations', icon: ClipboardList },
    { label: 'Merch orders', val: stats?.orders, tab: 'orders', icon: ShoppingBag },
  ];

  const content = [
    {
      label: 'Announcements',
      val: (siteData.announcements || []).filter((a) => a && a.active !== false).length,
      tab: 'announcements',
    },
    {
      label: 'DHYUTHI events',
      val: (siteData.dhyuthiEvents || []).length,
      tab: 'dhyuthi',
    },
    { label: 'Events', val: totalEvents, tab: 'events' },
    { label: 'Fest events', val: siteData.festEvents.length, tab: 'fest' },
    { label: 'Vault merch', val: siteData.merchProducts.length, tab: 'merch' },
    { label: 'Vault IDs', val: (siteData.vaultIds || []).length, tab: 'vault-ids' },
    { label: 'Project wings', val: siteData.projectWings.length, tab: 'wings' },
    { label: 'Wing projects', val: totalProjects, tab: 'wings' },
    { label: 'Directory people', val: siteData.directory.length, tab: 'directory' },
  ];

  return (
    <>
      <PageHeader
        title="Dashboard"
        text={
          stats
            ? `₹${stats.revenue.toLocaleString('en-IN')} collected online so far (test payments excluded)${
                stats.pending ? ` · ${stats.pending} checkout${stats.pending === 1 ? '' : 's'} still awaiting payment` : ''
              }.`
            : 'Loading activity...'
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        {activity.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              onClick={() => setActiveTab(kpi.tab)}
              className={`rounded-xl border p-5 text-left hover:shadow-md transition-all cursor-pointer ${
                kpi.highlight ? 'bg-iete-600 border-iete-600 text-white' : 'bg-white border-slate-200 hover:border-iete-300'
              }`}
            >
              <Icon className={`w-5 h-5 ${kpi.highlight ? 'text-iete-100' : 'text-iete-600'}`} />
              <div className={`font-display font-extrabold text-3xl mt-2 ${kpi.highlight ? 'text-white' : 'text-iete-950'}`}>
                {kpi.val ?? '–'}
              </div>
              <div className={`text-xs font-semibold mt-1 ${kpi.highlight ? 'text-iete-100' : 'text-slate-600'}`}>{kpi.label}</div>
            </button>
          );
        })}
      </div>

      <section className="adm-card">
        <div>
          <h3 className="font-display font-bold text-base text-iete-950">Website content</h3>
          <p className="adm-head-text">
            {saveState?.status === 'saving'
              ? saveState.message
              : saveState?.status === 'error'
              ? `Save error: ${saveState.message}`
              : `Everything is live${
                  published.updatedAt
                    ? ` · last saved ${new Date(published.updatedAt).toLocaleString('en-IN')}`
                    : ' · showing the built-in starter content'
                }.`}
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {content.map((c) => (
            <button
              key={c.label}
              onClick={() => setActiveTab(c.tab)}
              className="rounded-xl border border-slate-200 bg-iete-50 p-4 text-left hover:border-iete-300 cursor-pointer"
            >
              <div className="font-display font-extrabold text-2xl text-iete-950">{c.val}</div>
              <div className="text-xs text-slate-600">{c.label}</div>
              <div className="text-[11px] text-iete-600 font-semibold mt-1">Edit →</div>
            </button>
          ))}
        </div>
      </section>

      <section className="adm-card">
        <div>
          <h3 className="font-display font-bold text-base text-iete-950">Backup &amp; restore</h3>
          <p className="adm-head-text">
            Download a backup of all website content now and then. Loading a backup updates the
            live website automatically. <code>siteData.js</code> is for developers who want to
            update the starter content in the code.
          </p>
        </div>
        <FormActions>
          <Button
            icon={Download}
            onClick={() => {
              downloadTextFile('siteData.js', generateSiteDataModule(siteData), 'application/javascript;charset=utf-8');
              showToast('Downloaded siteData.js.');
            }}
          >
            Export siteData.js
          </Button>
          <FileButton icon={Upload} accept="application/json" onChange={handleImportJson}>
            Load backup
          </FileButton>
          <Button
            variant="primary"
            icon={Download}
            onClick={() => {
              downloadTextFile('cbit-iete-content-backup.json', JSON.stringify(siteData, null, 2), 'application/json');
              showToast('Backup downloaded.');
            }}
          >
            Download backup
          </Button>
        </FormActions>
      </section>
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
  {
    group: 'Activity',
    items: [
      { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'orders', label: 'Vault orders', icon: Package },
      { id: 'members', label: 'ISF members', icon: Users },
      { id: 'interviews', label: 'Interviews & EB', icon: Video },
      { id: 'registrations', label: 'Fest registrations', icon: ClipboardList },
      { id: 'inbox', label: 'Inbox', icon: Inbox },
    ],
  },
  {
    group: 'Website content',
    items: [
      { id: 'announcements', label: 'Announcements', icon: Megaphone },
      { id: 'dhyuthi', label: 'DHYUTHI events', icon: Sparkles },
      { id: 'events', label: 'Events', icon: Calendar },
      { id: 'fest', label: 'Fest arena', icon: Ticket },
      { id: 'merch', label: 'Vault: Merch', icon: ShoppingBag },
      { id: 'vault-ids', label: 'Vault: IDs', icon: IdCard },
      { id: 'wings', label: 'Project wings', icon: Cpu },
      { id: 'directory', label: 'Student chat directory', icon: MessageCircle },
      { id: 'membership', label: 'Membership plans', icon: CreditCard },
      { id: 'settings', label: 'Hero & About', icon: Settings },
    ],
  },
  {
    group: 'Security',
    items: [
      { id: 'security', label: 'Change password', icon: KeyRound },
    ],
  },
];

export default function AdminPage() {
  const { hasDraft, saveState, publishDraft, discardDraft, reloadPublished } = useSiteData();
  const [session, setSession] = useState(null);
  const [activeTab, setActiveTabState] = useState('overview');
  const [menuOpen, setMenuOpen] = useState(false); // phones and tablets only
  const setActiveTab = (id) => {
    setActiveTabState(id);
    setMenuOpen(false);
    if (window.innerWidth < 1024) {
      document.getElementById('admin-workspace')?.scrollIntoView({ behavior: 'smooth' });
    }
  };
  const [toast, setToast] = useState(null);

  const showToast = useCallback((msg, tone = 'ok') => {
    setToast({ msg, tone });
    setTimeout(() => setToast(null), tone === 'error' ? 6000 : 3500);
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

  const handleRetrySave = async () => {
    await publishDraft({ force: true });
  };

  const handleLogout = async () => {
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

  const current = NAV.flatMap((g) => g.items).find((t) => t.id === activeTab);

  return (
    <div className="adm-page">
      <header className="adm-top">
        <div className="adm-bar">
          <h1>CBIT IETE Admin</h1>
          <div className="adm-bar-actions">
            <Link to="/" className="adm-btn adm-btn--glass">
              <ExternalLink aria-hidden="true" /> View site
            </Link>
            <Button variant="glass" icon={LogOut} onClick={handleLogout}>
              Log out
            </Button>
          </div>
        </div>
      </header>

      <div className={`adm-status ${saveState?.status === 'error' ? 'is-draft' : ''}`}>
        <div className="adm-bar">
          {saveState?.status === 'error' || hasDraft ? (
            <>
              <div className="adm-status-text">
                <AlertTriangle className="text-iete-300" aria-hidden="true" />
                <span>
                  <strong>Could not save live:</strong> {saveState?.message || 'Please retry.'}
                </span>
              </div>
              <div className="adm-bar-actions">
                <Button
                  variant="glass"
                  icon={Undo2}
                  onClick={() => window.confirm('Revert to the last saved live version?') && discardDraft()}
                >
                  Revert
                </Button>
                <Button variant="white" icon={CloudUpload} onClick={handleRetrySave}>
                  Retry save
                </Button>
              </div>
            </>
          ) : saveState?.status === 'saving' ? (
            <div className="adm-status-text">
              <Loader2 className="animate-spin text-iete-600" aria-hidden="true" />
              <span>{saveState.message || 'Saving changes live...'}</span>
            </div>
          ) : saveState?.status === 'saved' ? (
            <div className="adm-status-text">
              <CheckCircle2 className="text-emerald-600" aria-hidden="true" />
              <span><strong>Saved live!</strong> Everyone now sees your updated website.</span>
            </div>
          ) : (
            <div className="adm-status-text">
              <CheckCircle2 className="text-emerald-600" aria-hidden="true" />
              <span>All changes save automatically to the live website.</span>
            </div>
          )}
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl shadow-2xl flex items-start gap-2 text-xs font-semibold ${
            toast.tone === 'error' ? 'bg-red-600 text-white' : 'bg-iete-950 text-white'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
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
            <span>{current?.label}</span>
            <ChevronDown aria-hidden="true" />
          </button>
          <div className="adm-nav-groups">
            {NAV.map((group) => (
              <div key={group.group}>
                <div className="adm-nav-title">{group.group}</div>
                {group.items.map((t) => {
                  const Icon = t.icon;
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setActiveTab(t.id)}
                      className={`adm-nav-item ${active ? 'is-active' : ''}`}
                    >
                      <Icon aria-hidden="true" />
                      {t.label}
                    </button>
                  );
                })}
              </div>
            ))}
            <p className="adm-nav-note">
              Every change you save updates the live website automatically.
            </p>
          </div>
        </nav>

        <div id="admin-workspace" className="adm-main">
          <SystemNotices session={session} errorsOnly={activeTab !== 'overview'} />
          {activeTab === 'overview' && <Overview setActiveTab={setActiveTab} showToast={showToast} />}
          {activeTab === 'orders' && <OrdersAdmin showToast={showToast} />}
          {activeTab === 'members' && <MembersAdmin showToast={showToast} />}
          {activeTab === 'registrations' && <RegistrationsAdmin showToast={showToast} />}
          {activeTab === 'inbox' && <InboxAdmin showToast={showToast} />}
          {activeTab === 'announcements' && <AnnouncementsAdmin />}
          {activeTab === 'dhyuthi' && <DhyuthiAdmin />}
          {activeTab === 'events' && <EventsAdmin />}
          {activeTab === 'fest' && <FestAdmin />}
          {activeTab === 'interviews' && <InterviewsAdmin showToast={showToast} />}
          {activeTab === 'merch' && <MerchAdmin section="merchProducts" />}
          {activeTab === 'vault-ids' && <MerchAdmin section="vaultIds" />}
          {activeTab === 'wings' && <WingsAdmin />}
          {activeTab === 'directory' && <DirectoryAdmin />}
          {activeTab === 'membership' && <MembershipAdmin />}
          {activeTab === 'settings' && <SiteSettingsAdmin />}
          {activeTab === 'security' && (
            <SecurityAdmin session={session} setSession={setSession} showToast={showToast} />
          )}
        </div>
      </div>
    </div>
  );
}
