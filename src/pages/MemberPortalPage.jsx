import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  User,
  Calendar,
  Clock,
  MapPin,
  Users,
  CreditCard,
  LogOut,
  Download,
  CheckCircle2,
  Ticket,
  ShoppingBag,
  Loader2,
  ArrowRight,
  RefreshCw,
  MessageCircle,
  Info,
  ExternalLink,
} from 'lucide-react';
import { api } from '../utils/api';

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatInr(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`;
}

function StatusPill({ status }) {
  if (status === 'expired') {
    return <span className="mp-status-pill mp-status-expired">Expired</span>;
  }
  if (status === 'expiring') {
    return <span className="mp-status-pill mp-status-expiring">Expiring soon</span>;
  }
  return <span className="mp-status-pill mp-status-active">Active</span>;
}

function EventQrCode({ payload, passId, eventName }) {
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320,
      color: { dark: '#05053a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [payload]);

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${passId}-${(eventName || 'event-pass').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-qr.png`;
    a.click();
  };

  return (
    <div className="mp-qr-panel">
      {dataUrl ? (
        <img src={dataUrl} alt={`Entry QR code for ${passId}`} className="mp-qr-img" />
      ) : (
        <div className="mp-qr-placeholder">Generating QR...</div>
      )}
      <div className="mp-qr-caption">{passId}</div>
      <div className="mp-qr-hint">Show this QR code at the event check-in desk</div>
      {dataUrl && (
        <button type="button" onClick={handleDownload} className="mp-qr-download mp-no-print">
          <Download size={13} /> Save QR
        </button>
      )}
    </div>
  );
}

function EventPassCard({ f }) {
  const hasNotes = Boolean(f.eventInstructions || f.specialNotes);
  return (
    <article className="mp-event-card">
      <div className="mp-event-head">
        <div>
          <div className="mp-event-id">Pass ID · {f.id}</div>
          <h3 className="mp-event-name">{f.eventName}</h3>
        </div>
        <span
          className={`mp-status-pill ${f.checkedIn ? 'mp-status-active' : 'mp-status-soft'}`}
          style={
            f.checkedIn
              ? undefined
              : { backgroundColor: 'rgba(255,255,255,0.16)', color: '#ffffff' }
          }
        >
          {f.checkedIn ? 'Checked In' : 'Confirmed Entry Pass'}
        </span>
      </div>

      <div className="mp-event-body">
        <div className="mp-event-info">
          <div className="mp-event-meta-grid">
            <div className="mp-meta-chip">
              <Calendar size={16} />
              <div>
                <div className="mp-meta-label">Date</div>
                <div className="mp-meta-val">{f.eventDate || 'TBA'}</div>
              </div>
            </div>
            {f.eventTime && (
              <div className="mp-meta-chip">
                <Clock size={16} />
                <div>
                  <div className="mp-meta-label">Event Hours</div>
                  <div className="mp-meta-val">{f.eventTime}</div>
                </div>
              </div>
            )}
            <div className="mp-meta-chip">
              <MapPin size={16} />
              <div>
                <div className="mp-meta-label">Venue</div>
                <div className="mp-meta-val">{f.venue || 'CBIT Campus'}</div>
              </div>
            </div>
            <div className="mp-meta-chip">
              <Users size={16} />
              <div>
                <div className="mp-meta-label">Fee Status</div>
                <div className="mp-meta-val">
                  {f.amount === 0 ? 'Free (ISF Waiver)' : `${formatInr(f.amount)} Paid`}
                </div>
              </div>
            </div>
          </div>

          {/* Allotted Slot */}
          <div className={`mp-slot-box${f.slot ? '' : ' is-pending'}`}>
            <Clock size={18} color={f.slot ? '#0304d2' : '#64748b'} style={{ flexShrink: 0, marginTop: '0.12rem' }} />
            <div>
              <div className="mp-slot-label">Your Allotted Slot</div>
              <div className="mp-slot-value">
                {f.slot || 'Your batch/time slot has not been assigned yet — check back closer to the event.'}
              </div>
            </div>
          </div>

          {/* Specialized Instructions & Team-specific Details */}
          {hasNotes && (
            <div className="mp-notes-box">
              <div className="mp-notes-title">
                <Info size={14} /> Specialized Details &amp; Instructions
              </div>
              {f.eventInstructions && <p className="mp-notes-text">{f.eventInstructions}</p>}
              {f.specialNotes && (
                <p className="mp-notes-text">
                  <strong>Note for your team:</strong> {f.specialNotes}
                </p>
              )}
            </div>
          )}

          {/* Team Summary */}
          <div className="mp-team-box">
            <div>
              <strong>Team:</strong> {f.teamName || 'Individual'}
              {f.track ? ` · Track: ${f.track}` : ''}
            </div>
            <div>
              <strong>Leader:</strong> {f.leader?.name || '—'}
              {f.leader?.rollNo ? ` (${f.leader.rollNo})` : ''}
              {f.college ? ` · ${f.college}` : ''}
            </div>
            {f.teammates?.length > 0 && (
              <div>
                <strong>Members:</strong> {f.teammates.join(', ')}
              </div>
            )}
          </div>

          {/* WhatsApp Group & Actions */}
          <div className="mp-event-actions mp-no-print">
            {f.whatsappLink ? (
              <a
                href={f.whatsappLink}
                target="_blank"
                rel="noopener noreferrer"
                className="mp-btn mp-btn-whatsapp"
              >
                <MessageCircle size={16} /> Join Event WhatsApp Group <ExternalLink size={14} />
              </a>
            ) : (
              <span className="mp-empty" style={{ padding: 0 }}>
                WhatsApp group link will appear here once shared by organizers.
              </span>
            )}
          </div>
        </div>

        {/* Scannable Entry QR Code */}
        <EventQrCode payload={f.qrPayload} passId={f.id} eventName={f.eventName} />
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ Login Form */

function MemberLoginCard({ onLoggedIn }) {
  const [step, setStep] = useState('identifier'); // 'identifier' | 'otp'
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const requestCode = async (e) => {
    e?.preventDefault();
    setError('');
    setNotice('');
    if (!identifier.trim()) {
      setError('Enter your registered Email, CBIT Roll No., Fest Pass ID, or ISF Member ID.');
      return;
    }
    setBusy(true);
    try {
      const res = await api('/api/member?action=request-otp', {
        method: 'POST',
        body: { identifier: identifier.trim() },
      });
      setSentTo(res.sentTo || 'your email');
      setNotice(
        res.devMode
          ? 'Temporary mode: Login code printed in the server terminal / Render Logs (Brevo email is not configured yet).'
          : `We sent a 6-digit login code to ${res.sentTo || 'your registered email'}.`
      );
      setStep('otp');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!/^\d{6}$/.test(code.trim())) {
      setError('Please enter the 6-digit code from your email.');
      return;
    }
    setBusy(true);
    try {
      await api('/api/member?action=verify-otp', {
        method: 'POST',
        body: { identifier: identifier.trim(), code: code.trim() },
      });
      onLoggedIn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mp-auth-wrap">
      <div className="mp-auth-card">
        <div className="mp-auth-head">
          <div className="mp-auth-logo">
            <img src="/IETE_Logo.png" alt="CBIT IETE Crest" />
          </div>
          <div>
            <span className="mp-auth-eyebrow">CBIT IETE · Student &amp; Member Portal</span>
            <h1 className="mp-auth-title">Student &amp; Member Login</h1>
          </div>
        </div>

        {step === 'identifier' ? (
          <form onSubmit={requestCode} className="mp-auth-body">
            <p className="mp-auth-desc">
              Sign in with the Email, CBIT Roll Number, Fest Pass ID, or ISF Member ID used when
              you registered to access your event entry QR codes, allotted slots, WhatsApp groups,
              merch orders, and membership pass.
            </p>

            {error && <div className="mp-alert mp-alert-error">{error}</div>}

            <div>
              <label htmlFor="member-identifier" className="mp-label">
                Email, Roll Number, Fest Pass ID, or ISF ID
              </label>
              <input
                id="member-identifier"
                type="text"
                required
                placeholder="e.g. you@cbit.ac.in, 160124735042, or CBIT-FEST-..."
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="mp-input"
              />
            </div>

            <button type="submit" disabled={busy} className="mp-btn mp-btn-primary">
              {busy && <Loader2 size={16} className="animate-spin" />}
              {busy ? 'Sending login code...' : 'Send 6-digit login code'}
            </button>

            <div className="mp-auth-foot">
              Need to register?{' '}
              <Link to="/fest-registrations" className="mp-text-btn">
                Fest Events
              </Link>{' '}
              ·{' '}
              <Link to="/membership" className="mp-text-btn">
                Take Membership
              </Link>
            </div>
          </form>
        ) : (
          <form onSubmit={verifyCode} className="mp-auth-body">
            {notice && <div className="mp-alert mp-alert-ok">{notice}</div>}
            {error && <div className="mp-alert mp-alert-error">{error}</div>}

            <div>
              <label htmlFor="member-otp" className="mp-label">
                6-digit code sent to {sentTo}
              </label>
              <input
                id="member-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="mp-input mp-input-otp"
              />
            </div>

            <button type="submit" disabled={busy} className="mp-btn mp-btn-primary">
              {busy && <Loader2 size={16} className="animate-spin" />}
              {busy ? 'Verifying...' : 'Verify & view my membership'}
            </button>

            <div className="mp-link-row">
              <button
                type="button"
                disabled={busy}
                onClick={requestCode}
                className="mp-text-btn"
              >
                Resend code
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep('identifier');
                  setCode('');
                  setError('');
                  setNotice('');
                }}
                className="mp-text-btn mp-text-muted"
              >
                ← Change account
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Unified Dashboard */

export default function MemberPortalPage() {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [activeTab, setActiveTab] = useState('all');

  const loadMember = useCallback(async () => {
    setLoadError('');
    try {
      const res = await api('/api/member?action=me');
      setData(res);
    } catch (err) {
      setLoadError(err.message);
      setData({ authed: false });
    }
  }, []);

  useEffect(() => {
    loadMember();
  }, [loadMember]);

  const handleLogout = async () => {
    await api('/api/member?action=logout', { method: 'POST' }).catch(() => {});
    setData({ authed: false });
  };

  if (!data) {
    return (
      <div className="mp-auth-wrap">
        <div style={{ fontSize: '0.9rem', color: '#4a505c', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Loader2 size={18} className="animate-spin" /> Loading your portal...
        </div>
      </div>
    );
  }

  if (!data.authed) {
    return (
      <div className="mp-page">
        {loadError && (
          <div style={{ maxWidth: '28rem', margin: '1rem auto 0', padding: '0 1rem' }}>
            <div className="mp-alert mp-alert-error">{loadError}</div>
          </div>
        )}
        <MemberLoginCard onLoggedIn={loadMember} />
      </div>
    );
  }

  const isMember = Boolean(data.isMember && data.activeMembership);
  const m = data.activeMembership;
  const p = data.profile || {};
  const olderMemberships = (data.memberships || []).slice(1);
  const festList = data.festRegistrations || [];
  const ordersList = data.merchOrders || [];

  const showMembership = isMember && (activeTab === 'all' || activeTab === 'membership');
  const showEvents = activeTab === 'all' || activeTab === 'events';
  const showOrders = activeTab === 'all' || activeTab === 'orders';

  return (
    <div className="mp-page">
      {/* Header Banner */}
      <section className="mp-hero">
        <div className="mp-container">
          <div className="mp-hero-row">
            <div>
              <span className="mp-auth-eyebrow">
                {isMember ? 'My Membership & Event Passes · CBIT IETE-ISF' : 'Student Event Portal · CBIT IETE'}
              </span>
              <h1 className="mp-hero-title">Welcome, {p.name || 'Student'}</h1>
              <p className="mp-hero-sub">
                {[p.rollNo, p.branch, p.year].filter(Boolean).join(' · ') || p.email || ''}
              </p>
            </div>
            <div className="mp-hero-actions">
              <button
                type="button"
                onClick={() => window.print()}
                className="mp-btn mp-btn-light"
              >
                <Download size={16} /> Print / Save Passes
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="mp-btn mp-btn-light"
              >
                <LogOut size={16} /> Log out
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="mp-container mp-main">
        {/* Clean Section Filter Tabs */}
        <div className="mp-tabs mp-no-print">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`mp-tab${activeTab === 'all' ? ' is-active' : ''}`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('events')}
            className={`mp-tab${activeTab === 'events' ? ' is-active' : ''}`}
          >
            Event Passes <span className="mp-tab-count">{festList.length}</span>
          </button>
          {isMember && (
            <button
              type="button"
              onClick={() => setActiveTab('membership')}
              className={`mp-tab${activeTab === 'membership' ? ' is-active' : ''}`}
            >
              Membership
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`mp-tab${activeTab === 'orders' ? ' is-active' : ''}`}
          >
            Merch Orders <span className="mp-tab-count">{ordersList.length}</span>
          </button>
        </div>

        {/* Non-members see Event Passes FIRST so their slots, WhatsApp & QR are front and center */}
        {!isMember && showEvents && (
          <section>
            <h2 className="mp-card-title" style={{ marginBottom: '1rem' }}>
              <Ticket size={19} color="#0304d2" /> My Event Passes ({festList.length})
            </h2>
            {festList.length === 0 ? (
              <div className="mp-card mp-empty">
                No event registrations found yet.{' '}
                <Link to="/fest-registrations" className="mp-text-btn">
                  Browse fest events →
                </Link>
              </div>
            ) : (
              <div className="mp-event-list">
                {festList.map((f) => (
                  <EventPassCard key={f.id} f={f} />
                ))}
              </div>
            )}
          </section>
        )}

        {/* Membership Pass & Validity (members only) */}
        {showMembership && (
          <>
            <div className="mp-top-grid">
              <div className="mp-pass-card">
            <div className="mp-pass-top">
              <div className="mp-pass-brand">
                <div className="mp-pass-logo">
                  <img src="/IETE_Logo.png" alt="IETE Crest" />
                </div>
                <div>
                  <div className="mp-pass-org">CBIT IETE Student Forum</div>
                  <div className="mp-pass-dept">Dept. of ECE · Hyderabad</div>
                </div>
              </div>
              <StatusPill status={m.validityStatus} />
            </div>

            <div className="mp-pass-mid">
              <h2 className="mp-pass-name">{p.name || 'Student Member'}</h2>
              <p className="mp-pass-plan">{m.planName}</p>
            </div>

            <div className="mp-pass-bottom">
              <div>
                <div className="mp-pass-field-label">ISF Member ID</div>
                <div className="mp-pass-field-val">{m.id}</div>
              </div>
              <div>
                <div className="mp-pass-field-label">Roll No.</div>
                <div className="mp-pass-field-val">{p.rollNo || '—'}</div>
              </div>
              <div>
                <div className="mp-pass-field-label">Taken On</div>
                <div className="mp-pass-field-val">{formatDate(m.takenAt)}</div>
              </div>
              <div>
                <div className="mp-pass-field-label">Valid Until</div>
                <div className="mp-pass-field-val">{formatDate(m.expiresAt)}</div>
              </div>
            </div>
          </div>

          <div className="mp-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <h2 className="mp-card-title">
                <Calendar size={18} color="#0304d2" /> Membership Validity
              </h2>
              <div className="mp-validity-number">
                {m.isExpired ? 'Expired' : `${m.daysRemaining} days`}
              </div>
              <div className="mp-validity-label">
                {m.isExpired
                  ? `Your plan ended on ${formatDate(m.expiresAt)}.`
                  : `remaining on your ${m.durationLabel} plan`}
              </div>

              <div className="mp-progress-track">
                <div
                  className={`mp-progress-fill${
                    m.isExpired ? ' is-expired' : m.expiringSoon ? ' is-expiring' : ''
                  }`}
                  style={{ width: `${m.isExpired ? 100 : Math.max(4, m.elapsedPct)}%` }}
                />
              </div>

              <div className="mp-date-pair">
                <div>
                  <div className="mp-date-label">Joined / Taken</div>
                  <div className="mp-date-val">{formatDate(m.takenAt)}</div>
                </div>
                <div>
                  <div className="mp-date-label">Expires On</div>
                  <div className="mp-date-val">{formatDate(m.expiresAt)}</div>
                </div>
              </div>
            </div>

            {(m.isExpired || m.expiringSoon) && (
              <Link
                to="/membership"
                className="mp-btn mp-btn-primary mp-no-print"
                style={{ marginTop: '1.25rem' }}
              >
                <RefreshCw size={15} /> Renew Membership <ArrowRight size={15} />
              </Link>
            )}
          </div>
        </div>

        {/* Personal & Payment Details */}
        <section className="mp-card">
          <h2 className="mp-card-title">
            <User size={18} color="#0304d2" /> Personal &amp; Membership Details
          </h2>
          <div className="mp-details-grid">
            <div className="mp-detail-item">
              <div className="mp-detail-label">Full Name</div>
              <div className="mp-detail-value">{p.name || '—'}</div>
            </div>
            <div className="mp-detail-item">
              <div className="mp-detail-label">CBIT Roll Number</div>
              <div className="mp-detail-value mp-detail-mono">{p.rollNo || '—'}</div>
            </div>
            <div className="mp-detail-item">
              <div className="mp-detail-label">Email Address</div>
              <div className="mp-detail-value">{p.email || '—'}</div>
            </div>
            <div className="mp-detail-item">
              <div className="mp-detail-label">Phone / WhatsApp</div>
              <div className="mp-detail-value">{p.phone || '—'}</div>
            </div>
            <div className="mp-detail-item">
              <div className="mp-detail-label">Department / Branch</div>
              <div className="mp-detail-value">{p.branch || '—'}</div>
            </div>
            <div className="mp-detail-item">
              <div className="mp-detail-label">Year of Study</div>
              <div className="mp-detail-value">{p.year || '—'}</div>
            </div>
            <div className="mp-detail-item">
              <div className="mp-detail-label">Primary Project Wing</div>
              <div className="mp-detail-value">{p.wing || 'Not assigned yet'}</div>
            </div>
            {p.tshirtSize && (
              <div className="mp-detail-item">
                <div className="mp-detail-label">Starter Kit T-Shirt Size</div>
                <div className="mp-detail-value">{p.tshirtSize}</div>
              </div>
            )}
            <div className="mp-detail-item">
              <div className="mp-detail-label">Printed ID Card</div>
              <div className="mp-detail-value">
                {m.cardIssued ? 'Issued' : 'Pending pickup at ECE Block'}
              </div>
            </div>
            <div className="mp-detail-item">
              <div className="mp-detail-label">Amount Paid</div>
              <div className="mp-detail-value">{formatInr(m.amount)}</div>
            </div>
            <div className="mp-detail-item">
              <div className="mp-detail-label">Payment Reference</div>
              <div className="mp-detail-value mp-detail-mono">{m.paymentId || '—'}</div>
            </div>
            <div className="mp-detail-item">
              <div className="mp-detail-label">Payment Type</div>
              <div className="mp-detail-value">
                {m.paymentMode === 'offline'
                  ? 'Offline (ECE Desk)'
                  : m.paymentMode === 'simulator'
                  ? 'Test Mode'
                  : 'Razorpay Online'}
              </div>
            </div>
          </div>
        </section>

        {/* Plan Perks */}
        {m.perks?.length > 0 && (
          <section className="mp-card mp-no-print">
            <h2 className="mp-card-title">
              <CreditCard size={18} color="#0304d2" /> Included Plan Benefits
            </h2>
            <ul className="mp-perks">
              {m.perks.map((perk) => (
                <li key={perk} className="mp-perk-item">
                  <CheckCircle2 size={16} color="#10b981" style={{ flexShrink: 0, marginTop: '0.15rem' }} />
                  <span>{perk}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Membership History (if renewed) */}
        {showMembership && olderMemberships.length > 0 && (
          <section className="mp-card mp-no-print">
            <h2 className="mp-card-title">Past Membership Records</h2>
            <div className="mp-list">
              {olderMemberships.map((rec) => (
                <div key={rec.id} className="mp-list-row">
                  <div>
                    <div className="mp-list-title">{rec.planName}</div>
                    <div className="mp-list-sub">
                      {rec.id} · Taken {formatDate(rec.takenAt)} · Expired {formatDate(rec.expiresAt)}
                    </div>
                  </div>
                  <StatusPill status={rec.validityStatus} />
                </div>
              ))}
            </div>
          </section>
        )}
          </>
        )}

        {/* Members see Event Passes with QR, Slot & WhatsApp right below Membership */}
        {isMember && showEvents && (
          <section>
            <h2 className="mp-card-title" style={{ marginBottom: '1rem' }}>
              <Ticket size={19} color="#0304d2" /> My Event Passes ({festList.length})
            </h2>
            {festList.length === 0 ? (
              <div className="mp-card mp-empty">
                No fest registrations linked yet.{' '}
                <Link to="/fest-registrations" className="mp-text-btn">
                  Browse fest events →
                </Link>
              </div>
            ) : (
              <div className="mp-event-list">
                {festList.map((f) => (
                  <EventPassCard key={f.id} f={f} />
                ))}
              </div>
            )}
          </section>
        )}

        {/* Linked Merch Orders */}
        {showOrders && (
          <section className="mp-card mp-no-print">
            <h2 className="mp-card-title">
              <ShoppingBag size={18} color="#0304d2" /> My Merch Orders ({ordersList.length})
            </h2>
            {ordersList.length === 0 ? (
              <div className="mp-empty">
                No merch orders yet.{' '}
                <Link to="/merch" className="mp-text-btn">
                  Visit the merch store →
                </Link>
              </div>
            ) : (
              <div className="mp-list">
                {ordersList.map((o) => (
                  <div key={o.id} className="mp-list-row">
                    <div>
                      <div className="mp-list-title">
                        {o.id} · {formatInr(o.amount)}
                      </div>
                      <div className="mp-list-sub">
                        {(o.lines || []).map((l) => `${l.title} (${l.size}) ×${l.qty}`).join(', ') || 'Club Merch'}
                        {' · '}Ordered {formatDate(o.createdAt)}
                      </div>
                    </div>
                    <span className="mp-status-pill mp-status-soft">
                      {o.fulfilment === 'collected' ? 'Collected' : 'Ready / To collect'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Subtle Membership CTA for Normal Event Users */}
        {!isMember && (
          <div className="mp-join-banner mp-no-print">
            <div>
              <h3 className="mp-join-title">Not an IETE-ISF member yet?</h3>
              <p className="mp-join-desc">
                Get free or discounted entry to future CBIT IETE fest events, priority access to
                VLSI/IoT lab hardware, and an official student membership ID.
              </p>
            </div>
            <Link to="/membership" className="mp-btn mp-btn-primary">
              Explore Membership <ArrowRight size={15} />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
