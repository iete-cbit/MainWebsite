import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import QRCode from 'qrcode';
import { useText } from '../context/SiteDataContext';
import {
  CheckCircle2,
  MessageCircle,
  ExternalLink,
  Calendar,
  Info,
  Printer,
  ArrowRight,
  Home,
  Download,
  QrCode,
} from 'lucide-react';
import { loadNextSteps } from '../utils/nextStepsStorage';
import { isWhatsAppUrl } from '../utils/groupLinks';

/**
 * Dedicated post-payment / post-registration page showing:
 *  - Confirmation summary (reference ID, payment ID, amount, student)
 *  - Scannable Entry QR Pass for event & fest registrations
 *  - Official WhatsApp group invite button(s)
 *  - Reporting slot / pickup info & important instructions
 */
export default function NextStepsPage() {
  const t = useText();
  const { state } = useLocation();
  const data = state?.nextSteps || loadNextSteps();
  const [qrUrl, setQrUrl] = useState('');

  const isEventPass = Boolean(
    data && (data.kind === 'fest' || data.kind === 'seat') && data.referenceId
  );
  const qrPayload = isEventPass
    ? `CBIT-IETE:FEST:${data.referenceId}:${String(data.rollNo || '').trim().toUpperCase()}`
    : '';

  useEffect(() => {
    if (!qrPayload) {
      setQrUrl('');
      return;
    }
    let alive = true;
    QRCode.toDataURL(qrPayload, {
      width: 280,
      margin: 2,
      color: { dark: '#05053a', light: '#ffffff' },
    })
      .then((url) => {
        if (alive) setQrUrl(url);
      })
      .catch(() => {
        if (alive) setQrUrl('');
      });
    return () => {
      alive = false;
    };
  }, [qrPayload]);

  if (!data) {
    return (
      <div className="ns-page">
        <div className="ns-empty">
          <div className="ns-empty-icon">
            <Info size={26} />
          </div>
          <h1 className="ns-empty-title">No Recent Confirmation Found</h1>
          <p className="ns-empty-text">
            If you have already registered for an event, applied for membership, or placed a Vault order,
            sign in to your Student Portal to view your pass, instructions, and WhatsApp group link.
          </p>
          <div className="ns-actions">
            <Link to="/login" className="ns-btn ns-btn--primary">
              Open Student Portal <ArrowRight size={16} />
            </Link>
            <Link to="/" className="ns-btn ns-btn--outline">
              <Home size={16} /> Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const groups = Array.isArray(data.whatsappGroups) ? data.whatsappGroups.filter((g) => g?.url) : [];
  const hasInstructions = Boolean(String(data.instructions || '').trim());
  const hasSlot = Boolean(String(data.slot || '').trim());

  return (
    <div className="ns-page">
      <section className="ns-hero">
        <div className="ns-container">
          <div className="ns-check">
            <CheckCircle2 size={32} />
          </div>
          <p className="ns-badge">
            {data.isTest ? `TEST PAYMENT · ${data.badge}` : data.badge || 'CONFIRMED'}
          </p>
          <h1 className="ns-title">{data.title || 'Confirmed!'}</h1>
          {data.subtitle && <p className="ns-subtitle">{data.subtitle}</p>}
        </div>
      </section>

      <div className="ns-container ns-body">
        {/* Reference Summary Strip */}
        <div className="ns-summary">
          {data.referenceId && (
            <div>
              <span className="ns-meta-lbl">Reference ID</span>
              <strong className="ns-meta-val ns-mono">{data.referenceId}</strong>
            </div>
          )}
          {data.paymentId && (
            <div>
              <span className="ns-meta-lbl">Payment ID</span>
              <strong className="ns-meta-val ns-mono">{data.paymentId}</strong>
            </div>
          )}
          {data.studentName && (
            <div>
              <span className="ns-meta-lbl">Student</span>
              <strong className="ns-meta-val">
                {data.studentName}
                {data.rollNo ? ` (${data.rollNo})` : ''}
              </strong>
            </div>
          )}
          <div>
            <span className="ns-meta-lbl">Amount</span>
            <strong className="ns-meta-val ns-paid">
              {Number(data.amount) > 0 ? `₹${data.amount}` : 'Free'}
            </strong>
          </div>
        </div>

        {/* Entry QR Pass for Events & DHYUTHI */}
        {isEventPass && (
          <section className="ns-card ns-card--qr">
            <div className="ns-qr-layout">
              <div className="ns-qr-box">
                {qrUrl ? (
                  <img
                    src={qrUrl}
                    alt={`Entry QR pass for ${data.referenceId}`}
                    className="ns-qr-img"
                  />
                ) : (
                  <div className="ns-qr-loading">
                    <QrCode size={40} />
                  </div>
                )}
              </div>
              <div className="ns-qr-info">
                <p className="ns-badge" style={{ color: 'var(--color-iete-600)', marginBottom: '0.3rem' }}>
                  Event Entry Pass
                </p>
                <h2 className="ns-card-title">Your Check-In QR Code</h2>
                <p className="ns-card-sub">
                  Show this QR code at the event entry desk. The IETE team will scan it to mark your attendance automatically.
                </p>
                <div className="ns-qr-meta">
                  <span>Pass ID: <strong className="ns-mono">{data.referenceId}</strong></span>
                  {(data.studentName || data.rollNo) && (
                    <span>
                      <strong>{data.studentName}</strong>
                      {data.rollNo ? ` · ${data.rollNo}` : ''}
                    </span>
                  )}
                </div>
                {qrUrl && (
                  <div className="ns-actions">
                    <a
                      href={qrUrl}
                      download={`iete-pass-${data.referenceId}.png`}
                      className="ns-btn ns-btn--primary"
                    >
                      <Download size={15} /> Download QR Pass
                    </a>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* WhatsApp Group Invites */}
        <section className="ns-card ns-card--wa">
          <div className="ns-card-head">
            <div className="ns-wa-icon">
              <MessageCircle size={22} />
            </div>
            <div>
              <h2 className="ns-card-title">{t('shared.confirm.groupsTitle')}</h2>
              <p className="ns-card-sub">
                {t('shared.confirm.groupsText')}
              </p>
            </div>
          </div>

          {groups.length > 0 ? (
            <div className="ns-wa-list">
              {groups.map((g) => {
                const isWa = isWhatsAppUrl(g.url);
                return (
                  <a
                    key={g.url}
                    href={g.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`ns-btn ${isWa ? 'ns-btn--wa' : 'ns-btn--primary'}`}
                    style={isWa ? undefined : { width: '100%', padding: '0.92rem 1.25rem', fontSize: '0.95rem' }}
                  >
                    {isWa ? <MessageCircle size={18} /> : <ExternalLink size={17} />}
                    <span>{g.label || (isWa ? 'Join WhatsApp Group' : 'Open Link')}</span>
                    <ExternalLink size={15} />
                  </a>
                );
              })}
            </div>
          ) : (
            <div className="ns-wa-pending">
              Group links haven&apos;t been added yet. Please check your Student Portal shortly or visit the CBIT IETE Desk for updates.
            </div>
          )}
        </section>

        {/* Slot & Important Instructions */}
        {(hasSlot || hasInstructions) && (
          <section className="ns-card">
            <h2 className="ns-card-title" style={{ marginBottom: '0.85rem' }}>
              {t('shared.confirm.infoTitle')}
            </h2>

            {hasSlot && (
              <div className="ns-slot">
                <Calendar size={17} />
                <span>{data.slot}</span>
              </div>
            )}

            {hasInstructions && (
              <div className="ns-instructions">{data.instructions}</div>
            )}
          </section>
        )}

        {/* Portal Reminder & Navigation */}
        <div className="ns-footer-card">
          <p className="ns-footer-note">
            {data.portalHint ||
              'You can view your confirmation, updates, and WhatsApp group anytime in the Student Portal.'}
          </p>
          <div className="ns-actions">
            <Link to="/login" className="ns-btn ns-btn--primary">
              Open Student Portal <ArrowRight size={16} />
            </Link>
            <button type="button" onClick={() => window.print()} className="ns-btn ns-btn--outline">
              <Printer size={15} /> Save / Print
            </button>
            <Link to={data.backTo || '/'} className="ns-btn ns-btn--ghost">
              {data.backLabel || 'Back to Home'}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
