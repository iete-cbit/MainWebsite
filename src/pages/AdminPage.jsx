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
  Info,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import { api } from '../utils/api';
import { generateSiteDataModule, downloadTextFile } from '../utils/cmsExport';
import { EventsAdmin, FestAdmin, MerchAdmin } from '../components/admin/AdminCatalogEditors';
import {
  WingsAdmin,
  DirectoryAdmin,
  MembershipAdmin,
  SiteSettingsAdmin,
} from '../components/admin/AdminCommunityEditors';
import {
  OrdersAdmin,
  MembersAdmin,
  RegistrationsAdmin,
  InboxAdmin,
  isPaid,
} from '../components/admin/AdminRecords';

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

function SystemNotices({ session }) {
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
  if (!notes.length) return null;
  const tones = {
    error: 'bg-red-50 border-red-200 text-red-800',
    warn: 'bg-amber-50 border-amber-200 text-amber-900',
    info: 'bg-white border-iete-200 text-slate-700',
  };
  return (
    <div className="space-y-2">
      {notes.map((n, i) => {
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

function Overview({ setActiveTab, showToast, onPublish, publishing }) {
  const { siteData, published, hasDraft, replaceAllData } = useSiteData();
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
        showToast('Backup loaded as a draft. Check it, then press Publish.');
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
    { label: 'Events', val: totalEvents, tab: 'events' },
    { label: 'Fest events', val: siteData.festEvents.length, tab: 'fest' },
    { label: 'Merch products', val: siteData.merchProducts.length, tab: 'merch' },
    { label: 'Project wings', val: siteData.projectWings.length, tab: 'wings' },
    { label: 'Wing projects', val: totalProjects, tab: 'wings' },
    { label: 'Directory people', val: siteData.directory.length, tab: 'directory' },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display font-bold text-2xl text-iete-950">Dashboard</h2>
        <p className="text-xs text-slate-500 mt-1">
          {stats
            ? `₹${stats.revenue.toLocaleString('en-IN')} collected online so far (test payments excluded)${
                stats.pending ? ` · ${stats.pending} checkout${stats.pending === 1 ? '' : 's'} still awaiting payment` : ''
              }.`
            : 'Loading activity...'}
        </p>
      </div>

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

      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-lg text-iete-950">Website content</h3>
            <p className="text-xs text-slate-500 mt-1">
              {hasDraft
                ? 'You have unpublished edits. Only you can see them until you publish.'
                : `Everything is live${
                    published.updatedAt
                      ? ` · last published ${new Date(published.updatedAt).toLocaleString('en-IN')}`
                      : ' · showing the built-in starter content'
                  }.`}
            </p>
          </div>
          {hasDraft && (
            <button
              onClick={onPublish}
              disabled={publishing}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-iete-600 hover:bg-iete-700 text-white text-xs font-bold cursor-pointer"
            >
              <CloudUpload className="w-4 h-4" /> Publish to website
            </button>
          )}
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
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <h3 className="font-display font-bold text-lg text-iete-950">Backup &amp; restore</h3>
        <p className="text-xs text-slate-600 leading-relaxed">
          Download a backup of all website content now and then. Loading a backup puts it in your
          draft so you can check it before publishing. <code className="bg-slate-100 px-1 rounded">siteData.js</code>{' '}
          is for developers who want to update the starter content in the code.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => {
              downloadTextFile('cbit-iete-content-backup.json', JSON.stringify(siteData, null, 2), 'application/json');
              showToast('Backup downloaded.');
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-iete-600 hover:bg-iete-700 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" /> Download backup (JSON)
          </button>
          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold cursor-pointer hover:border-iete-300">
            <Upload className="w-4 h-4" /> Load backup
            <input type="file" accept="application/json" onChange={handleImportJson} className="hidden" />
          </label>
          <button
            onClick={() => {
              downloadTextFile('siteData.js', generateSiteDataModule(siteData), 'application/javascript;charset=utf-8');
              showToast('Downloaded siteData.js.');
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold cursor-pointer hover:border-iete-300"
          >
            <Download className="w-4 h-4" /> Export siteData.js
          </button>
        </div>
      </div>
    </div>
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
    <div className="space-y-6 max-w-xl">
      <div>
        <h2 className="font-display font-bold text-2xl text-iete-950">Change password</h2>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {error}
          </div>
        )}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Current password</label>
          <PasswordInput
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-iete-600"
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
          className="px-5 py-2.5 rounded-xl bg-iete-600 hover:bg-iete-700 disabled:opacity-70 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          {busy ? 'Updating password...' : 'Update password'}
        </button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ Page */

const NAV = [
  {
    group: 'Activity',
    items: [
      { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'orders', label: 'Merch orders', icon: Package },
      { id: 'members', label: 'ISF members', icon: Users },
      { id: 'registrations', label: 'Fest registrations', icon: ClipboardList },
      { id: 'inbox', label: 'Inbox', icon: Inbox },
    ],
  },
  {
    group: 'Website content',
    items: [
      { id: 'events', label: 'Events', icon: Calendar },
      { id: 'fest', label: 'Fest arena', icon: Ticket },
      { id: 'merch', label: 'Merch store', icon: ShoppingBag },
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
  const { hasDraft, draftSavedLocally, publishDraft, discardDraft, reloadPublished } = useSiteData();
  const [session, setSession] = useState(null);
  const [activeTab, setActiveTabState] = useState('overview');
  const setActiveTab = (id) => {
    setActiveTabState(id);
    if (window.innerWidth < 1024) {
      document.getElementById('admin-workspace')?.scrollIntoView({ behavior: 'smooth' });
    }
  };
  const [toast, setToast] = useState(null);
  const [publishing, setPublishing] = useState('');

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

  const handlePublish = async () => {
    setPublishing('Publishing...');
    try {
      try {
        await publishDraft({ onProgress: setPublishing });
      } catch (err) {
        if (err.status !== 409) throw err;
        if (!window.confirm(`${err.message}\n\nPublish your version anyway?`)) return;
        await publishDraft({ force: true, onProgress: setPublishing });
      }
      showToast('Published! Everyone now sees the updated website.');
    } catch (err) {
      if (err.status === 401) loadSession();
      showToast(err.message, 'error');
    } finally {
      setPublishing('');
    }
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

  return (
    <div className="bg-iete-50 min-h-screen">
      {/* Top bar */}
      <div className="bg-iete-600 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-mono-tech uppercase tracking-widest text-iete-100 font-semibold">
              CBIT IETE · Coordinator console
            </span>
            <h1 className="font-display font-extrabold text-2xl">Website Admin Panel</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold"
            >
              View site <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Log out
            </button>
          </div>
        </div>
      </div>

      {/* Publish bar */}
      <div className={`border-b ${hasDraft ? 'bg-iete-950 text-white border-iete-950' : 'bg-white border-iete-100'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          {hasDraft ? (
            <>
              <div className="flex items-center gap-2 text-xs">
                <AlertTriangle className="w-4 h-4 text-iete-300 shrink-0" />
                <span>
                  <strong>Unpublished changes.</strong> Only you can see them (open any page to preview).
                  {!draftSavedLocally && ' Large photos: publish before closing this tab.'}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => window.confirm('Throw away all unpublished changes?') && discardDraft()}
                  disabled={Boolean(publishing)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" /> Discard
                </button>
                <button
                  onClick={handlePublish}
                  disabled={Boolean(publishing)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-white text-iete-700 hover:bg-iete-50 text-xs font-bold cursor-pointer"
                >
                  {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudUpload className="w-3.5 h-3.5" />}
                  {publishing || 'Publish to website'}
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" /> All content changes are live.
              <span className="hidden sm:inline text-slate-400">Edits you make below stay private until you publish.</span>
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

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 grid lg:grid-cols-12 gap-8 items-start">
        <aside className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-3 space-y-4 lg:sticky lg:top-6">
          {NAV.map((group) => (
            <div key={group.group}>
              <div className="px-3 pb-1.5 text-[10px] font-mono-tech uppercase tracking-wider text-slate-400 font-semibold">
                {group.group}
              </div>
              <div className="space-y-0.5">
                {group.items.map((t) => {
                  const Icon = t.icon;
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setActiveTab(t.id)}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-left transition-colors cursor-pointer ${
                        active ? 'bg-iete-600 text-white' : 'text-slate-700 hover:bg-iete-50'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="mx-3 pt-3 border-t border-slate-100 flex gap-2 text-[11px] text-slate-500 leading-relaxed">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            Content edits are saved as a draft. Activity changes (orders, members) save instantly.
          </div>
        </aside>

        <div id="admin-workspace" className="lg:col-span-9 space-y-6 scroll-mt-6">
          <SystemNotices session={session} />
          {activeTab === 'overview' && (
            <Overview
              setActiveTab={setActiveTab}
              showToast={showToast}
              onPublish={handlePublish}
              publishing={Boolean(publishing)}
            />
          )}
          {activeTab === 'orders' && <OrdersAdmin showToast={showToast} />}
          {activeTab === 'members' && <MembersAdmin showToast={showToast} />}
          {activeTab === 'registrations' && <RegistrationsAdmin showToast={showToast} />}
          {activeTab === 'inbox' && <InboxAdmin showToast={showToast} />}
          {activeTab === 'events' && <EventsAdmin />}
          {activeTab === 'fest' && <FestAdmin />}
          {activeTab === 'merch' && <MerchAdmin />}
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
