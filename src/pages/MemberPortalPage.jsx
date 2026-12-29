import React, { useState, useEffect, useCallback } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  User,
  Calendar,
  CalendarDays,
  Clock,
  MapPin,
  Users,
  CreditCard,
  LogOut,
  Download,
  CheckCircle2,
  CircleAlert,
  Ticket,
  ShoppingBag,
  Loader2,
  ArrowRight,
  RefreshCw,
  MessageCircle,
  Info,
  ExternalLink,
  Award,
  Receipt,
  X,
  FileDown,
  Video,
  Lock,
  ClipboardList,
  Star,
  UserRound,
} from 'lucide-react';
import { waitClosesAt } from '../utils/interviewPanel';
import { api } from '../utils/api';
import { notifyStudentAuthChange } from '../utils/useStudentProfile';
import { turnOffDevice } from '../utils/chatAlerts';
import { feedbackAddress } from '../utils/feedback';
import { CBIT_FULL_NAME } from '../utils/collegeValidation';
import { STUDY_YEARS, rollYearNote, withRoll } from '../utils/studyYear';
import CollegePicker from '../components/CollegePicker';
import TextBlock from '../components/TextBlock';
import { isWhatsAppUrl } from '../utils/groupLinks';
import { useSiteData, useText } from '../context/SiteDataContext';
import SiteLogo from '../components/SiteLogo';
import DuePaymentCard from '../components/DuePaymentCard';
import YearNote from '../components/YearNote';
import { JoinButton, MeetingState, meetingNote, nowAndLater, useMeetings } from '../components/meetings/meetingParts';
import { meetingDay, meetingTime, startOf } from '../utils/meetings';
import { useNow } from '../utils/useEvents';

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  let line = '';
  let curY = y;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = words[i];
      curY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

function drawCertificate(canvas, cert, logoImg) {
  const W = 1600;
  const H = 1130;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Base ivory paper
  ctx.fillStyle = '#fcfdff';
  ctx.fillRect(0, 0, W, H);

  // Subtle corner royal-blue triangles
  ctx.fillStyle = '#05053a';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(190, 0);
  ctx.lineTo(0, 190);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(W, H);
  ctx.lineTo(W - 190, H);
  ctx.lineTo(W, H - 190);
  ctx.closePath();
  ctx.fill();

  // Secondary royal-blue accent stripes
  ctx.fillStyle = '#0304d2';
  ctx.beginPath();
  ctx.moveTo(190, 0);
  ctx.lineTo(222, 0);
  ctx.lineTo(0, 222);
  ctx.lineTo(0, 190);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(W - 190, H);
  ctx.lineTo(W - 222, H);
  ctx.lineTo(W, H - 222);
  ctx.lineTo(W, H - 190);
  ctx.closePath();
  ctx.fill();

  // Outer royal-blue & inner gold frames
  ctx.strokeStyle = '#0304d2';
  ctx.lineWidth = 5;
  ctx.strokeRect(48, 48, W - 96, H - 96);

  ctx.strokeStyle = '#c59b27';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(64, 64, W - 128, H - 128);

  // Subtle background seal ring
  ctx.save();
  ctx.strokeStyle = 'rgba(3, 4, 210, 0.045)';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(W / 2, H / 2 + 20, 290, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Crest logo
  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    ctx.drawImage(logoImg, W / 2 - 58, 108, 116, 116);
  }

  ctx.textAlign = 'center';

  // Institution & forum headers
  ctx.fillStyle = '#05053a';
  ctx.font = '800 30px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('CHAITANYA BHARATHI INSTITUTE OF TECHNOLOGY (A)', W / 2, 276);

  ctx.fillStyle = '#475569';
  ctx.font = '600 20px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Chaitanya Bharathi Institute of Technology  ·  IETE Student Forum (ISF)', W / 2, 314);

  // Certificate Title
  ctx.fillStyle = '#0304d2';
  ctx.font = '800 56px Georgia, "Times New Roman", serif';
  ctx.fillText(String(cert.title || 'CERTIFICATE').toUpperCase(), W / 2, 412);

  // Gold divider
  ctx.strokeStyle = '#c59b27';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 190, 442);
  ctx.lineTo(W / 2 + 190, 442);
  ctx.stroke();

  // Presented to
  ctx.fillStyle = '#64748b';
  ctx.font = 'italic 26px Georgia, serif';
  ctx.fillText('This certificate is proudly presented to', W / 2, 502);

  // Recipient Name
  ctx.fillStyle = '#05053a';
  ctx.font = '800 58px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(cert.recipientName || 'Student', W / 2, 580);

  // Name underline
  const nameWidth = Math.min(820, Math.max(360, ctx.measureText(cert.recipientName || 'Student').width + 80));
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - nameWidth / 2, 602);
  ctx.lineTo(W / 2 + nameWidth / 2, 602);
  ctx.stroke();

  if (cert.rollNo) {
    ctx.fillStyle = '#475569';
    ctx.font = '600 22px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(`Roll No: ${cert.rollNo}`, W / 2, 642);
  }

  // Body description
  const bodyText =
    cert.type === 'membership'
      ? `for being a registered active member of the CBIT IETE Student Forum under the "${cert.subtitle}" plan${
          cert.wing ? ` (${cert.wing})` : ''
        }, valid from ${formatDate(cert.issuedAt)} to ${formatDate(cert.expiresAt)}.`
      : `for active participation in "${cert.subtitle}"${
          cert.teamName ? ` with team "${cert.teamName}"` : ''
        }${cert.track ? ` (${cert.track})` : ''}, organized by the CBIT IETE Student Forum${
          cert.eventDate ? ` on ${cert.eventDate}` : ''
        }.`;

  ctx.fillStyle = '#334155';
  ctx.font = '500 26px "Plus Jakarta Sans", Arial, sans-serif';
  wrapCanvasText(ctx, bodyText, W / 2, cert.rollNo ? 706 : 684, 1120, 40);

  // Bottom signature lines & metadata
  const sigY = 928;
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(230, sigY);
  ctx.lineTo(540, sigY);
  ctx.moveTo(W - 540, sigY);
  ctx.lineTo(W - 230, sigY);
  ctx.stroke();

  ctx.fillStyle = '#05053a';
  ctx.font = '700 20px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Faculty Coordinator', 385, sigY + 34);
  ctx.fillText('Chairperson · IETE-ISF', W - 385, sigY + 34);

  ctx.fillStyle = '#64748b';
  ctx.font = '500 16px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('CBIT, Hyderabad', 385, sigY + 60);
  ctx.fillText('CBIT IETE Student Forum', W - 385, sigY + 60);

  // Center certificate verification metadata
  ctx.fillStyle = '#475569';
  ctx.font = '600 17px "JetBrains Mono", Consolas, monospace';
  ctx.fillText(`ID: ${cert.id}`, W / 2, 922);
  ctx.fillStyle = '#64748b';
  ctx.font = '500 16px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(`Issued: ${formatDate(cert.issuedAt)}`, W / 2, 954);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 14px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Official Digital Record · cbit-iete-portal.onrender.com', W / 2, 1022);
}

function CertificateModal({ cert, onClose }) {
  const { logo } = useSiteData().siteData.siteDetails;
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    const render = (img) => {
      if (!active) return;
      const canvas = document.createElement('canvas');
      drawCertificate(canvas, cert, img);
      setPreviewUrl(canvas.toDataURL('image/png'));
    };
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => render(img);
    img.onerror = () => render(null);
    img.src = logo;
    return () => {
      active = false;
    };
  }, [cert, logo]);

  const handleDownloadPng = () => {
    if (!previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = `${cert.id}.png`;
    a.click();
  };

  return (
    <div className="mp-modal-backdrop mp-no-print" onClick={onClose} role="dialog" aria-modal="true">
      <div className="mp-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mp-modal-head">
          <div>
            <div className="mp-detail-label">{cert.badge} · {cert.id}</div>
            <h3 className="mp-modal-title">{cert.title} — {cert.subtitle}</h3>
          </div>
          <button type="button" onClick={onClose} className="mp-icon-btn" aria-label="Close certificate preview">
            <X size={18} />
          </button>
        </div>
        <div className="mp-modal-body">
          {previewUrl ? (
            <img src={previewUrl} alt={`${cert.title} for ${cert.recipientName}`} className="mp-cert-preview" />
          ) : (
            <div className="mp-cert-loading">Rendering certificate...</div>
          )}
        </div>
        <div className="mp-modal-foot">
          {cert.fileUrl && (
            <a href={cert.fileUrl} target="_blank" rel="noopener noreferrer" className="mp-btn mp-btn-outline">
              <ExternalLink size={15} /> Open Official File
            </a>
          )}
          <button type="button" onClick={handleDownloadPng} disabled={!previewUrl} className="mp-btn mp-btn-primary">
            <Download size={15} /> Download PNG Certificate
          </button>
        </div>
      </div>
    </div>
  );
}

function paymentModeLabel(mode, amount) {
  if (mode === 'free' || Number(amount || 0) === 0) return 'Free / ISF Waiver';
  if (mode === 'offline') return 'Offline (IETE desk)';
  if (mode === 'simulator') return 'Test Mode';
  if (mode === 'imported') return 'Paid outside the website';
  return 'Razorpay Online';
}

function paymentStatusLabel(status) {
  if (status === 'paid') return 'Paid';
  if (status === 'confirmed') return 'Confirmed';
  if (status === 'cancelled') return 'Cancelled';
  return 'Pending';
}

function downloadPaymentReceipt(payment, profile) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Receipt ${escapeHtml(payment.id)} - CBIT IETE</title>
<style>
  body { font-family: Arial, sans-serif; color: #05053a; background: #f3f5ff; margin: 0; padding: 32px; }
  .card { max-width: 640px; margin: 0 auto; background: #fff; border: 1px solid #d5daf0; border-radius: 14px; overflow: hidden; }
  .head { background: #05053a; color: #fff; padding: 24px 28px; display: flex; justify-content: space-between; align-items: center; }
  .body { padding: 28px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin: 18px 0; }
  .lbl { font-size: 11px; text-transform: uppercase; color: #64748b; letter-spacing: .06em; }
  .val { font-size: 14px; font-weight: 700; margin-top: 3px; word-break: break-word; }
  .total { border-top: 2px solid #e2e8f0; margin-top: 18px; padding-top: 14px; display: flex; justify-content: space-between; font-size: 18px; font-weight: 800; }
  .note { margin-top: 20px; font-size: 12px; color: #64748b; text-align: center; }
</style>
</head>
<body>
  <div class="card">
    <div class="head">
      <div>
        <div style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#9ba6ff;">CBIT IETE Student Forum</div>
        <div style="font-size:20px;font-weight:800;margin-top:4px;">Payment Receipt</div>
      </div>
      <div style="font-size:12px;font-weight:700;background:#10b981;color:#022c22;padding:5px 12px;border-radius:99px;">${escapeHtml(paymentStatusLabel(payment.status).toUpperCase())}</div>
    </div>
    <div class="body">
      <div class="grid">
        <div><div class="lbl">Reference ID</div><div class="val">${escapeHtml(payment.id)}</div></div>
        <div><div class="lbl">Date</div><div class="val">${escapeHtml(formatDate(payment.createdAt))}</div></div>
        <div><div class="lbl">Student Name</div><div class="val">${escapeHtml(profile.name || '—')}</div></div>
        <div><div class="lbl">Roll No.</div><div class="val">${escapeHtml(profile.rollNo || '—')}</div></div>
        <div><div class="lbl">Category</div><div class="val">${escapeHtml(payment.categoryLabel)}</div></div>
        <div><div class="lbl">Payment Mode</div><div class="val">${escapeHtml(paymentModeLabel(payment.paymentMode, payment.amount))}</div></div>
        <div><div class="lbl">Item / Event</div><div class="val">${escapeHtml(payment.title)}</div></div>
        <div><div class="lbl">Gateway Payment ID</div><div class="val">${escapeHtml(payment.paymentId || '—')}</div></div>
      </div>
      <div class="total">
        <span>Amount</span>
        <span>${escapeHtml(payment.amount === 0 ? 'Free (₹0)' : formatInr(payment.amount))}</span>
      </div>
      <div class="note">Chaitanya Bharathi Institute of Technology · IETE Student Forum · Hyderabad<br/>Generated from the official CBIT IETE Student &amp; Member Portal.</div>
    </div>
  </div>
</body>
</html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${payment.id}-receipt.html`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportPaymentsCsv(payments) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['Date', 'Reference ID', 'Category', 'Description', 'Payment Mode', 'Status', 'Gateway Payment ID', 'Amount (INR)'];
  const rows = payments.map((p) => [
    formatDate(p.createdAt),
    p.id,
    p.categoryLabel,
    p.title,
    paymentModeLabel(p.paymentMode, p.amount),
    paymentStatusLabel(p.status),
    p.paymentId || '',
    p.amount,
  ]);
  const csv = [header, ...rows].map((r) => r.map(esc).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'cbit-iete-payment-history.csv';
  a.click();
  URL.revokeObjectURL(url);
}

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
  const eventInstructions = String(f.eventInstructions ?? '').trim();
  const specialNotes = String(f.specialNotes ?? '').trim();
  const eventTime = String(f.eventTime ?? '').trim();
  const hasNotes = Boolean(eventInstructions || specialNotes);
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
            {eventTime && (
              <div className="mp-meta-chip">
                <Clock size={16} />
                <div>
                  <div className="mp-meta-label">Event Hours</div>
                  <div className="mp-meta-val">{eventTime}</div>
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
            <Clock size={18} color={f.slot ? 'var(--color-iete-600)' : '#64748b'} style={{ flexShrink: 0, marginTop: '0.12rem' }} />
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
              {eventInstructions && <p className="mp-notes-text">{eventInstructions}</p>}
              {specialNotes && (
                <p className="mp-notes-text">
                  <strong>Note for your team:</strong> {specialNotes}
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
            {f.feedback && (
              <Link to={feedbackAddress(f.feedback.eventId)} className={`mp-btn ${f.feedback.sent ? 'mp-btn-outline' : 'mp-btn-primary'}`}>
                <Star size={16} /> {f.feedback.sent ? 'Your feedback' : 'Give feedback'}
              </Link>
            )}
            {(f.links || []).map((link) => (
              <a
                key={link.url}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`mp-btn ${isWhatsAppUrl(link.url) ? 'mp-btn-whatsapp' : 'mp-btn-outline'}`}
              >
                {isWhatsAppUrl(link.url) && <MessageCircle size={16} />} {link.label} <ExternalLink size={14} />
              </a>
            ))}
            {!f.links?.length && (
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

/* ------------------------------------------------------------------ Auth Card (Sign In / Sign Up) */

function MemberLoginCard({ onLoggedIn, redirectNotice }) {
  const t = useText();
  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [step, setStep] = useState('form'); // 'form' | 'otp'
  const [identifier, setIdentifier] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupName, setSignupName] = useState('');
  const [study, setStudy] = useState({ rollNo: '', year: '' });
  const [isCbitStudent, setIsCbitStudent] = useState(false);
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setStep('form');
    setCode('');
    setError('');
    setNotice('');
  };

  const requestCode = async (e) => {
    e?.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      let res;
      if (mode === 'signup') {
        if (!signupEmail.trim() || !study.rollNo.trim() || !signupName.trim()) {
          setError('Please enter your Email Address, Roll Number, and Full Name.');
          setBusy(false);
          return;
        }
        res = await api('/api/member?action=signup-request-otp', {
          method: 'POST',
          body: {
            email: signupEmail.trim(),
            rollNo: study.rollNo.trim(),
            college: isCbitStudent ? 'CHAITANYA BHARATHI INSTITUTE OF TECHNOLOGY' : '',
            name: signupName.trim(),
            year: study.year,
            isCbitStudent,
          },
        });
      } else {
        if (!identifier.trim()) {
          setError('Enter your registered Email, Roll Number, Fest Pass ID, or ISF Member ID.');
          setBusy(false);
          return;
        }
        res = await api('/api/member?action=request-otp', {
          method: 'POST',
          body: { identifier: identifier.trim() },
        });
      }
      setSentTo(res.sentTo || 'your email');
      setNotice(
        res.devMode
          ? 'Temporary mode: Login code printed in the server terminal / Render Logs (Brevo email is not configured yet).'
          : `We sent a 6-digit verification code to ${res.sentTo || 'your email'}.`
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
      if (mode === 'signup') {
        await api('/api/member?action=signup-verify-otp', {
          method: 'POST',
          body: { email: signupEmail.trim(), code: code.trim() },
        });
      } else {
        await api('/api/member?action=verify-otp', {
          method: 'POST',
          body: {
            identifier: identifier.trim(),
            code: code.trim(),
          },
        });
      }
      window.dispatchEvent(new Event('iete-auth-change'));
      notifyStudentAuthChange();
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
            <SiteLogo />
          </div>
          <div>
            {t('shared.portal.eyebrow') && <span className="mp-auth-eyebrow">{t('shared.portal.eyebrow')}</span>}
            <h1 className="mp-auth-title">
              {t(mode === 'signup' ? 'shared.portal.signUpTitle' : 'shared.portal.signInTitle')}
            </h1>
          </div>
        </div>

        {/* Sign In / Sign Up Switch */}
        {step === 'form' && (
          <div className="mp-mode-switch" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => switchMode('signin')}
              className={`mp-mode-btn${mode === 'signin' ? ' is-active' : ''}`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => switchMode('signup')}
              className={`mp-mode-btn${mode === 'signup' ? ' is-active' : ''}`}
            >
              Sign Up
            </button>
          </div>
        )}

        {step === 'form' ? (
          mode === 'signin' ? (
            <form onSubmit={requestCode} className="mp-auth-body">
              {redirectNotice && <div className="mp-alert mp-alert-ok">{redirectNotice}</div>}
              <p className="mp-auth-desc">
                {t('shared.portal.signInText')}
              </p>

              {error && <div className="mp-alert mp-alert-error">{error}</div>}

              <div>
                <label htmlFor="member-identifier" className="mp-label">
                  Email or Roll Number
                </label>
                <input
                  id="member-identifier"
                  type="text"
                  required
                  placeholder="e.g. you@gmail.com or your roll number"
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
                New here?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="mp-text-btn"
                >
                  Create an account with Email &amp; Roll No. →
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={requestCode} className="mp-auth-body">
              {redirectNotice && <div className="mp-alert mp-alert-ok">{redirectNotice}</div>}
              <p className="mp-auth-desc">
                {t('shared.portal.signUpText')}
              </p>

              {error && <div className="mp-alert mp-alert-error">{error}</div>}

              <div>
                <label htmlFor="signup-email" className="mp-label">
                  Email Address *
                </label>
                <input
                  id="signup-email"
                  type="email"
                  required
                  placeholder="e.g. you@gmail.com"
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  className="mp-input"
                />
              </div>

              <div>
                <label htmlFor="signup-roll" className="mp-label">
                  Roll Number *
                </label>
                <input
                  id="signup-roll"
                  type="text"
                  required
                  placeholder="e.g. your college roll number"
                  value={study.rollNo}
                  onChange={(e) => setStudy(withRoll(study, e.target.value.toUpperCase()))}
                  className="mp-input"
                />
              </div>

              <div>
                <label htmlFor="signup-name" className="mp-label">
                  Full Name *
                </label>
                <input
                  id="signup-name"
                  type="text"
                  required
                  placeholder="e.g. Sai Charan"
                  value={signupName}
                  onChange={(e) => setSignupName(e.target.value)}
                  className="mp-input"
                />
              </div>

              <div>
                <label htmlFor="signup-year" className="mp-label">
                  Year of Study *
                </label>
                <select
                  id="signup-year"
                  required
                  value={study.year}
                  onChange={(e) => setStudy({ ...study, year: e.target.value })}
                  className="mp-input"
                >
                  <option value="">Select year</option>
                  {STUDY_YEARS.map((y) => <option key={y}>{y}</option>)}
                </select>
                <YearNote {...study} isCbit={isCbitStudent} onUse={(year) => setStudy({ ...study, year })} />
              </div>

              <label className="mp-cbit-check">
                <input
                  type="checkbox"
                  checked={isCbitStudent}
                  onChange={(e) => setIsCbitStudent(e.target.checked)}
                />
                <span>I belong to CBIT</span>
              </label>

              <button type="submit" disabled={busy} className="mp-btn mp-btn-primary">
                {busy && <Loader2 size={16} className="animate-spin" />}
                {busy ? 'Sending verification OTP...' : 'Send signup OTP'}
              </button>

              <div className="mp-auth-foot">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="mp-text-btn"
                >
                  Sign in here →
                </button>
              </div>
            </form>
          )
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
              {busy
                ? 'Verifying...'
                : mode === 'signup'
                ? 'Verify & Create Account'
                : 'Verify & Sign In'}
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
                  setStep('form');
                  setCode('');
                  setError('');
                  setNotice('');
                }}
                className="mp-text-btn mp-text-muted"
              >
                ← Back
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Immediate Full College Name Step */

function CollegeNameGateCard({ email, rollNo, onSaved, onLogout }) {
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!selected?.name) {
      setError('Please search and select your college from the list, or add its full official name manually.');
      return;
    }

    setBusy(true);
    try {
      await api('/api/member?action=update-college', {
        method: 'POST',
        body: {
          college: selected.name,
          aisheCode: selected.aisheCode || '',
          isCustom: Boolean(selected.isCustom),
        },
      });
      notifyStudentAuthChange();
      await onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mp-auth-wrap">
      <div className="mp-auth-card mp-auth-card--college">
        <div className="mp-auth-head">
          <div className="mp-auth-logo">
            <SiteLogo />
          </div>
          <div>
            <span className="mp-auth-eyebrow">One Quick Step · {rollNo || email}</span>
            <h1 className="mp-auth-title">Select Your College</h1>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mp-auth-body">
          <p className="mp-auth-desc">
            Search and select your college to continue.
          </p>

          {error && <div className="mp-alert mp-alert-error">{error}</div>}

          <div>
            <label htmlFor="full-college-name" className="mp-label">
              College / University *
            </label>
            <CollegePicker
              inputId="full-college-name"
              value={selected}
              onChange={(next) => {
                setSelected(next);
                setError('');
              }}
              emailHint={email}
              rollHint={rollNo}
              autoFocus
            />
          </div>

          <button type="submit" disabled={busy || !selected?.name} className="mp-btn mp-btn-primary">
            {busy && <Loader2 size={16} className="animate-spin" />}
            {busy ? 'Saving college...' : 'Save & Continue to Dashboard'}
          </button>

          <div className="mp-auth-foot">
            <button type="button" onClick={onLogout} className="mp-text-btn mp-text-muted">
              ← Sign out ({email})
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Account & Roll Number Card */

/* ------------------------------------------------------------------ Inline Roll Number & CBIT Account Controls */

function AccountDetailsFields({ account, outdated, onUpdated }) {
  const [editing, setEditing] = useState(false);
  const [rollInput, setRollInput] = useState(account.rollNo || '');
  const [busy, setBusy] = useState(false);
  const [cbitBusy, setCbitBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setRollInput(account.rollNo || '');
  }, [account.rollNo]);

  const saveRoll = async (e) => {
    e.preventDefault();
    await sendRoll(rollInput);
  };

  const sendRoll = async (rollNo) => {
    setError('');
    setSuccess('');
    if (!rollNo.trim()) {
      setError('Please enter your new roll number.');
      return;
    }
    setBusy(true);
    try {
      const res = await api('/api/member?action=update-rollno', {
        method: 'POST',
        body: { rollNo: rollNo.trim() },
      });
      notifyStudentAuthChange();
      await onUpdated();
      setSuccess(`Roll number updated to ${res.rollNo}.${res.year && res.year !== account.year ? ` Your year is now ${res.year}.` : ''}`);
      setEditing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const study = { rollNo: rollInput, year: editing ? withRoll(account, rollInput).year : account.year, isCbit: account.isCbitStudent };
  const saveYear = async (year) => {
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await api('/api/member?action=update-year', { method: 'POST', body: { year } });
      notifyStudentAuthChange();
      setSuccess(`Year of study updated to ${year}.`);
      await onUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCbit = async (checked) => {
    setError('');
    setSuccess('');
    setCbitBusy(true);
    try {
      await api('/api/member?action=update-cbit', {
        method: 'POST',
        body: { isCbitStudent: checked },
      });
      notifyStudentAuthChange();
      setSuccess(checked ? 'Saved as CBIT student.' : 'Updated college status.');
      await onUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setCbitBusy(false);
    }
  };

  return (
    <>
      <div className="mp-detail-item">
        <div className="mp-detail-label">Verified Email</div>
        <div className="mp-detail-value">{account.email || '—'}</div>
      </div>

      <div className="mp-detail-item">
        <div className="mp-detail-label">Linked Roll Number</div>
        {!editing ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.6rem', marginTop: '0.1rem' }}>
            <span className="mp-detail-value mp-detail-mono">{account.rollNo || 'Not set'}</span>
            <button
              type="button"
              onClick={() => {
                setEditing(true);
                setError('');
                setSuccess('');
                setRollInput(account.rollNo || '');
              }}
              className="mp-btn mp-btn-outline mp-btn-sm mp-no-print"
              style={{ padding: '0.28rem 0.65rem', fontSize: '0.72rem' }}
            >
              Change Roll Number
            </button>
          </div>
        ) : (
          <form onSubmit={saveRoll} className="mp-roll-form mp-no-print" style={{ marginTop: '0.25rem' }}>
            <input
              type="text"
              required
              placeholder="New Roll No."
              value={rollInput}
              onChange={(e) => setRollInput(e.target.value.toUpperCase())}
              className="mp-input mp-roll-input"
            />
            <button type="submit" disabled={busy} className="mp-btn mp-btn-primary mp-btn-sm">
              {busy ? 'Checking...' : 'Save'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setError('');
                setRollInput(account.rollNo || '');
              }}
              className="mp-btn mp-btn-outline mp-btn-sm"
            >
              Cancel
            </button>
          </form>
        )}
        {editing ? <YearNote {...study} /> : account.hasAccount && !busy && rollYearNote(study)?.use && <YearNote {...study} onUse={saveYear} />}
        {!editing && outdated && (
          <div className="year-note" role="status">
            <CircleAlert aria-hidden="true" />
            <span>Your membership still says {[outdated.rollNo, outdated.year].filter(Boolean).join(', ')}.</span>
            <button type="button" disabled={busy} onClick={() => sendRoll(account.rollNo)}>Correct it</button>
          </div>
        )}
        {error && <div className="mp-alert mp-alert-error" style={{ marginTop: '0.45rem' }}>{error}</div>}
        {success && <div className="mp-alert mp-alert-ok" style={{ marginTop: '0.45rem' }}>{success}</div>}
      </div>

      <div className="mp-detail-item mp-no-print">
        <div className="mp-detail-label">College</div>
        <label className="mp-cbit-check" style={{ marginTop: '0.2rem' }}>
          <input
            type="checkbox"
            checked={Boolean(account.isCbitStudent)}
            disabled={cbitBusy}
            onChange={(e) => handleToggleCbit(e.target.checked)}
          />
          <span>I belong to CBIT</span>
        </label>
      </div>
    </>
  );
}

function SavedProfileEditor({ profile, onUpdated }) {
  const { branches } = useSiteData().siteData.formOptions;
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Filled in when it opens, so that a reload of the portal never wipes what is being typed
  const open = () => {
    setForm({
      name: profile.name || '',
      phone: profile.phone || '',
      college: profile.college || '',
      aisheCode: profile.aisheCode || '',
      collegeState: profile.collegeState || '',
      collegeDistrict: profile.collegeDistrict || '',
      collegeVerified: Boolean(profile.collegeVerified),
      isCustomCollege: false,
      officialEmail: profile.officialEmail || '',
      branch: profile.branch || '',
      year: profile.year || '',
      section: profile.section || '',
      fatherName: profile.fatherName || '',
      dob: profile.dob || '',
      address: profile.address || '',
    });
    setEditing(true);
    setError('');
    setSuccess('');
  };

  // The year can also be corrected in the card above, while this form is open
  useEffect(() => {
    setForm((f) => ({ ...f, year: profile.year || '' }));
  }, [profile.year]);

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await api('/api/member?action=update-profile', {
        method: 'POST',
        body: form,
      });
      notifyStudentAuthChange();
      await onUpdated();
      setSuccess('Saved!');
      setEditing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ marginTop: '1.25rem', paddingTop: '1.1rem', borderTop: '1px solid #e2e8f0' }} className="mp-no-print">
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: editing ? '0.9rem' : '0.35rem' }}>
        <div>
          <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--color-iete-950)' }}>
            Auto-Fill Registration Details
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
            Your details will auto-fill future registration forms.
          </div>
        </div>
        {!editing && (
          <button
            type="button"
            onClick={open}
            className="mp-btn mp-btn-primary mp-btn-sm"
          >
            {profile.phone || profile.college || profile.branch ? 'Edit Personal Details' : 'Add Personal Details'}
          </button>
        )}
      </div>

      {error && <div className="mp-alert mp-alert-error" style={{ marginBottom: '0.75rem' }}>{error}</div>}
      {success && <div className="mp-alert mp-alert-ok" style={{ marginBottom: '0.75rem' }}>{success}</div>}

      {editing && (
        <form onSubmit={handleSave} className="mp-details-grid" style={{ gap: '0.85rem' }}>
          <div>
            <label className="mp-label" htmlFor="prof-name">Full Name</label>
            <input id="prof-name" type="text" placeholder="Your full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mp-input" />
          </div>
          <div>
            <label className="mp-label" htmlFor="prof-phone">Phone / WhatsApp</label>
            <input id="prof-phone" type="tel" placeholder="10-digit mobile number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mp-input" />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="mp-label" htmlFor="prof-college">College / University</label>
            <CollegePicker
              inputId="prof-college"
              value={
                form.college
                  ? {
                      name: form.college,
                      aisheCode: form.aisheCode,
                      state: form.collegeState,
                      district: form.collegeDistrict,
                      verified: form.collegeVerified,
                      isCustom: form.isCustomCollege,
                    }
                  : null
              }
              onChange={(sel) =>
                setForm({
                  ...form,
                  college: sel?.name || '',
                  aisheCode: sel?.aisheCode || '',
                  collegeState: sel?.state || '',
                  collegeDistrict: sel?.district || '',
                  collegeVerified: Boolean(sel?.verified),
                  isCustomCollege: Boolean(sel?.isCustom),
                })
              }
              emailHint={profile.officialEmail || profile.email || ''}
              rollHint={profile.rollNo || ''}
            />
          </div>
          <div>
            <label className="mp-label" htmlFor="prof-official-email">Official College Email</label>
            <input id="prof-official-email" type="email" placeholder="e.g. name@cbit.ac.in" value={form.officialEmail} onChange={(e) => setForm({ ...form, officialEmail: e.target.value })} className="mp-input" />
          </div>
          <div>
            <label className="mp-label" htmlFor="prof-year">Year of Study</label>
            <select id="prof-year" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} className="mp-input">
              <option value="">Select year</option>
              {STUDY_YEARS.map((y) => <option key={y}>{y}</option>)}
            </select>
            <YearNote rollNo={profile.rollNo} year={form.year} isCbit={form.college === CBIT_FULL_NAME} onUse={(year) => setForm({ ...form, year })} />
          </div>
          <div>
            <label className="mp-label" htmlFor="prof-branch">Branch / Department</label>
            <select
              id="prof-branch"
              value={form.branch}
              onChange={(e) => setForm({ ...form, branch: e.target.value })}
              className="mp-input"
            >
              <option value="">Select branch</option>
              {branches.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
              {form.branch && !branches.some((b) => b.value === form.branch) && (
                <option value={form.branch}>{form.branch}</option>
              )}
            </select>
          </div>
          <div>
            <label className="mp-label" htmlFor="prof-section">Section</label>
            <input id="prof-section" type="text" placeholder="e.g. A / B / 1" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value.toUpperCase() })} className="mp-input" />
          </div>
          <div>
            <label className="mp-label" htmlFor="prof-father">Father&apos;s Name (optional)</label>
            <input id="prof-father" type="text" placeholder="As per SSC" value={form.fatherName} onChange={(e) => setForm({ ...form, fatherName: e.target.value })} className="mp-input" />
          </div>
          <div>
            <label className="mp-label" htmlFor="prof-dob">Date of Birth (optional)</label>
            <input id="prof-dob" type="date" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} className="mp-input" />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="mp-label" htmlFor="prof-address">Residential Address (optional)</label>
            <textarea id="prof-address" rows={2} placeholder="House No., Street, Area, City, PIN" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="mp-input" />
          </div>
          <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
            <button type="submit" disabled={busy} className="mp-btn mp-btn-primary mp-btn-sm">
              {busy ? 'Saving...' : 'Save Personal Details'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setError('');
              }}
              className="mp-btn mp-btn-outline mp-btn-sm"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Unified Dashboard */

function fmtInterviewTime(iso) {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** For committee members and alumni on the People list: they fill in what the website shows about them. */
function DetailsCard({ details }) {
  return (
    <section className={`mp-card mp-iv-card mp-no-print${details.ask ? ' mp-me-ask' : ''}`}>
      <h2 className="mp-card-title">
        <UserRound size={19} color="var(--color-iete-600)" /> {details.ask ? 'Please fill in your details' : 'My details on the website'}
      </h2>
      <p className="mp-iv-text">
        {details.ask
          ? `You are listed on the website${details.title ? ` as ${details.title}` : ''}. Still missing: ${details.missing.join(', ')}.`
          : 'Your photo, links and bio on the Chat with a Student page. Keep them up to date here.'}
      </p>
      <Link to="/my-details" className={`mp-btn ${details.ask ? 'mp-btn-primary mp-eb-open' : 'mp-btn-outline'}`}>
        {details.ask ? 'Fill in my details' : 'Change my details'} <ArrowRight size={15} />
      </Link>
    </section>
  );
}

/** For team heads and other interview panel members who are also students here. */
function PanelCard({ panel }) {
  return (
    <section className="mp-card mp-iv-card mp-no-print">
      <h2 className="mp-card-title">
        <ClipboardList size={19} color="var(--color-iete-600)" /> {panel.isHead ? `${panel.team} Head Dashboard` : 'Interview panel'}
      </h2>
      <p className="mp-iv-text">
        {panel.isHead
          ? 'Join the interview room once for all interviews, and evaluate each candidate on the form of your team.'
          : `You are on the interview panel as ${panel.title}. Join the interview room once for all interviews, and fill in one scorecard together with the other Core Committee members.`}
      </p>
      <Link to={panel.page} className="mp-btn mp-btn-primary">
        {panel.isHead ? 'Open my dashboard' : 'Open the interviews'} <ArrowRight size={15} />
      </Link>
    </section>
  );
}

/** For Core Committee members who are also students here: their next online meeting, with the Join button. */
function MeetingsCard({ groups }) {
  const { home } = useMeetings();
  const now = useNow(10000);
  if (!home?.person) return null;
  const { open, later } = nowAndLater(home.meetings, now);
  const next = open[0] || later[0];
  return (
    <section className="mp-card mp-iv-card mp-no-print">
      <h2 className="mp-card-title">
        <CalendarDays size={19} color="var(--color-iete-600)" /> {groups} meetings
      </h2>
      {next ? (
        <>
          <div>
            <p className="mp-mtg-title"><strong>{next.title}</strong> <MeetingState meeting={next} now={now} /></p>
            <p className="mp-iv-time">{meetingTime(startOf(next))}, {meetingDay(startOf(next))}</p>
          </div>
          {meetingNote(next, now) && <p className="mp-iv-text">{meetingNote(next, now)}</p>}
        </>
      ) : <p className="mp-iv-text">No meeting is planned right now. New ones appear here by themselves.</p>}
      <div className="mp-mtg-buttons">
        {next && <JoinButton meeting={next} now={now} className="mp-btn" main="mp-btn-primary" wait="mp-iv-wait" />}
        <Link to="/meetings" className="mp-btn mp-btn-outline">All meetings <ArrowRight size={15} /></Link>
      </div>
    </section>
  );
}

/** For accepted members in their second year: the Executive Board form, and later that it was sent. */
function RecruitmentCard({ recruitment }) {
  const sent = recruitment.state === 'submitted';
  return (
    <section className="mp-card mp-iv-card mp-no-print">
      <h2 className="mp-card-title">
        {sent ? <CheckCircle2 size={19} color="#047857" /> : <ClipboardList size={19} color="var(--color-iete-600)" />}{' '}
        {sent ? 'Recruitment form received' : 'Executive Board recruitment'}
      </h2>
      <p className="mp-iv-text">
        {sent
          ? `You sent it on ${fmtInterviewTime(recruitment.submittedAt)}. Your interview time will appear here once the IETE team sets it.`
          : 'Your membership is accepted and you are in your second year, so you can apply for the Executive Board.'}
      </p>
      <Link to="/eb-recruitment" className={`mp-btn ${sent ? 'mp-btn-outline' : 'mp-btn-primary mp-eb-open'}`}>
        {sent ? 'See my answers' : 'Fill Recruitment Form'} <ArrowRight size={15} />
      </Link>
    </section>
  );
}

/** Events that are over and still wait for this student's feedback. */
function FeedbackCard({ passes }) {
  const events = [...new Map(passes.filter((f) => f.feedback && !f.feedback.sent).map((f) => [f.feedback.eventId, f])).values()];
  if (!events.length) return null;
  return (
    <section className="mp-card mp-iv-card mp-no-print">
      <h2 className="mp-card-title">
        <Star size={19} color="var(--color-iete-600)" /> {events.length === 1 ? `How was ${events[0].eventName}?` : 'How were the events?'}
      </h2>
      <p className="mp-iv-text">
        {passes.some((f) => f.certificateLocked)
          ? 'Your feedback takes about a minute. Your certificate opens as soon as you send it.'
          : 'Your feedback takes about a minute and helps us make the next event better.'}
      </p>
      {events.length === 1 ? (
        <Link to={feedbackAddress(events[0].feedback.eventId)} className="mp-btn mp-btn-primary mp-eb-open">Give feedback <ArrowRight size={15} /></Link>
      ) : (
        <ul className="mp-fb-list">
          {events.map((f) => (
            <li key={f.id}>
              <span>{f.eventName}</span>
              <Link to={feedbackAddress(f.feedback.eventId)} className="mp-btn mp-btn-outline mp-btn-sm">Give feedback <ArrowRight size={14} /></Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The interview as it is now: its time can change by itself while the page is open. */
function useInterviewNow(interview) {
  const [fresh, setFresh] = useState(null);
  const id = interview.status === 'scheduled' && decodeURIComponent(interview.joinUrl.split('/').pop());
  useEffect(() => {
    setFresh(null);
    if (!id) return undefined;
    let current = true;
    const look = async () => {
      if (document.visibilityState !== 'visible') return;
      const now = await api('/api/interview?action=wait', { method: 'POST', body: { id, here: false } }).catch(() => null);
      if (!current || !now) return;
      const { state, slotAt, minutes, opensAt } = now;
      if (opensAt) setFresh({ slotAt, minutes, opensAt });
      else if (state === 'finished' || state === 'missed') setFresh({ status: state === 'finished' ? 'done' : 'no_show', joinUrl: '' });
    };
    const timer = setInterval(look, 60000);
    document.addEventListener('visibilitychange', look);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [id, interview]);
  return { ...interview, ...fresh };
}

/** The Executive Board interview: when it is, the Join button, and later the result. */
function InterviewCard({ interview: loaded }) {
  const interview = useInterviewNow(loaded);
  const { desk } = useSiteData().siteData.siteDetails;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 20000);
    return () => clearInterval(timer);
  }, []);
  const { slotAt, minutes, status, joinUrl, result, ebRole, round } = interview;

  if (result === 'selected') {
    return (
      <section className="mp-card mp-iv-card is-eb mp-no-print">
        <h2 className="mp-card-title">
          <Award size={19} color="#047857" /> You're on the Executive Board{ebRole ? `: ${ebRole}` : ''}{interview.team && !ebRole.includes(interview.team) ? ` (${interview.team} team)` : ''}
        </h2>
        <p className="mp-iv-text">
          Congratulations! You were selected for the IETE-ISF Executive Board ({round}). The IETE Vault is now
          open to you for merch and your Executive Board ID card.
        </p>
        <Link to="/vault" className="mp-btn mp-btn-primary">
          Open the IETE Vault <ArrowRight size={15} />
        </Link>
      </section>
    );
  }
  if (result === 'not_selected') {
    return (
      <section className="mp-card mp-iv-card mp-no-print">
        <h2 className="mp-card-title">
          <Award size={19} color="var(--color-iete-600)" /> Executive Board interview result
        </h2>
        <p className="mp-iv-text">
          Thank you for interviewing. You were not selected for the Executive Board in the {round} round. You can
          still take part in the chapter's wings, events and fests.
        </p>
      </section>
    );
  }

  const opens = new Date(interview.opensAt).getTime();
  const closes = waitClosesAt(slotAt, minutes);
  const canJoin = Boolean(joinUrl) && now >= opens && now <= closes;

  return (
    <section className="mp-card mp-iv-card mp-no-print">
      <h2 className="mp-card-title">
        <Video size={19} color="var(--color-iete-600)" /> Executive Board interview
      </h2>
      {status === 'scheduled' ? (
        <>
          <div className="mp-iv-time">{fmtInterviewTime(slotAt)}</div>
          <p className="mp-iv-text">
            A live video call with the interview panel of team heads and senior members, about {minutes} minutes (India time).
          </p>
          {canJoin ? (
            <a href={joinUrl} target="_blank" rel="noopener noreferrer" className="mp-btn mp-btn-primary">
              <Video size={16} /> Enter waiting room
            </a>
          ) : now < opens ? (
            <button type="button" disabled className="mp-btn mp-btn-light mp-iv-wait">
              <Lock size={15} /> Waiting room opens at{' '}
              {new Date(opens).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}
            </button>
          ) : (
            <div className="mp-alert mp-alert-error">
              Your interview time has passed. If you missed it, contact the IETE team at the {desk} for another time.
            </div>
          )}
          <ul className="mp-iv-tips">
            <li>Your time can still change when other interviews are shorter or longer. This page always shows the present one.</li>
            <li>Use a phone or laptop with a camera and microphone, from a quiet place.</li>
            <li>The waiting room opens in a new tab. Allow the camera and microphone when your browser asks.</li>
            <li>You can enter the waiting room once the first interview of that day starts. Be there 10 minutes before your time at the latest.</li>
            <li>The panel lets candidates in one after the other. Keep the page open: you go in by yourself.</li>
            <li>If your connection drops, stay on the page: it brings you back by itself.</li>
          </ul>
        </>
      ) : status === 'no_show' ? (
        <div className="mp-alert mp-alert-error">
          You did not join your interview on {fmtInterviewTime(slotAt)}. Contact the IETE team at the {desk} if
          you would like another time.
        </div>
      ) : (
        <p className="mp-iv-text">
          Your interview is done. Thank you! Your result will appear here once the panel publishes it.
        </p>
      )}
    </section>
  );
}

export default function MemberPortalPage({ cartCount, onOpenCart, onOpenSimulator }) {
  const { desk } = useSiteData().siteData.siteDetails;
  const t = useText();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get('next') || '';
  const safeNext = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '';

  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [paidNote, setPaidNote] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [previewCert, setPreviewCert] = useState(null);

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

  const handleAuthSuccess = useCallback(async () => {
    try {
      const res = await api('/api/member?action=me');
      setData(res);
      if (safeNext && ((res?.authed && !res?.needsCollege) || (res?.panel && /^\/(team-head|interview)/.test(safeNext)) || (res?.meetings && /^\/meetings/.test(safeNext)) || (res?.details && safeNext === '/my-details'))) {
        navigate(safeNext, { replace: true });
      } else if (res?.panel?.isHead && !safeNext) navigate('/team-head', { replace: true });
    } catch (err) {
      setLoadError(err.message);
      setData({ authed: false });
    }
  }, [safeNext, navigate]);

  const handleLogout = async () => {
    await turnOffDevice().catch(() => {}); // chat messages must not pop up here any more
    await api('/api/member?action=logout', { method: 'POST' }).catch(() => {});
    notifyStudentAuthChange();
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

  // On the interview panel, but not a student here: there is nothing else to show
  if (!data.authed && data.panel && !safeNext) return <Navigate to={data.panel.page} replace />;
  if (!data.authed && data.meetings && !safeNext) return <Navigate to="/meetings" replace />;
  // Listed on the website, but neither on the panel nor a student here
  if (!data.authed && data.details && !safeNext) return <Navigate to="/my-details" replace />;

  if (!data.authed) {
    return (
      <div className="mp-page">
        {loadError && (
          <div style={{ maxWidth: '28rem', margin: '1rem auto 0', padding: '0 1rem' }}>
            <div className="mp-alert mp-alert-error">{loadError}</div>
          </div>
        )}
        <MemberLoginCard
          onLoggedIn={handleAuthSuccess}
          redirectNotice={
            safeNext === '/membership'
              ? 'Please sign in to apply for CBIT membership.'
              : /^\/projects\/(?:[^/]+\/)?pitch$/.test(safeNext)
              ? 'Please sign in to join a wing or pitch a project.'
              : /^\/(team-head|interview)/.test(safeNext)
              ? 'Please sign in to open your interviews.'
              : safeNext.startsWith('/meetings')
              ? 'Please sign in to open your meetings.'
              : safeNext === '/my-details'
              ? 'Please sign in to open your details.'
              : safeNext.startsWith('/feedback/')
              ? 'Please sign in with the email you registered for the event with.'
              : safeNext === '/eb-recruitment'
              ? 'Please sign in to open the recruitment form.'
              : /^\/(events\/|fest-registrations)/.test(safeNext)
              ? 'Please sign in to register for this event.'
              : ''
          }
        />
      </div>
    );
  }

  if (data.due) {
    return (
      <div className="mp-page">
        <DuePaymentCard
          key={`${data.due.rollNo}-${data.due.amount}`}
          due={data.due}
          onOpenSimulator={onOpenSimulator}
          onChanged={async (message) => {
            notifyStudentAuthChange();
            setPaidNote(message);
            await loadMember();
          }}
          onLogout={handleLogout}
        />
      </div>
    );
  }

  if (data.needsCollege) {
    return (
      <div className="mp-page">
        <CollegeNameGateCard
          email={data.studentAccount?.email || data.profile?.email || ''}
          rollNo={data.studentAccount?.rollNo || data.profile?.rollNo || ''}
          onSaved={handleAuthSuccess}
          onLogout={handleLogout}
        />
      </div>
    );
  }

  const isMember = Boolean(data.isMember && data.activeMembership);
  const m = data.activeMembership;
  const p = data.profile || {};
  const olderMemberships = (data.memberships || []).slice(1);
  const festList = data.festRegistrations || [];
  const ordersList = data.merchOrders || [];
  const certsList = data.certificates || [];
  const pendingCerts = data.pendingCertificates || [];
  const lockedCerts = festList.filter((f) => f.certificateLocked);
  const paymentsList = data.payments || [];
  const paymentSummary = data.paymentSummary || { totalPaid: 0, paidCount: 0, pendingCount: 0 };

  const showMembership = isMember && (activeTab === 'all' || activeTab === 'membership');
  const showEvents = activeTab === 'all' || activeTab === 'events';
  const showCertificates = activeTab === 'all' || activeTab === 'certificates';
  const showOrders = activeTab === 'all' || activeTab === 'orders';
  const showPayments = activeTab === 'all' || activeTab === 'payments';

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
              {data.isExecutiveBoard && (
                <button type="button" onClick={onOpenCart} className="mp-btn mp-btn-light">
                  <ShoppingBag size={16} /> Vault Bag
                  {cartCount > 0 && <span className="mp-bag-count">{cartCount}</span>}
                </button>
              )}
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
        {paidNote && <div className="mp-alert mp-alert-ok mp-no-print" role="status">{paidNote}</div>}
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
            onClick={() => setActiveTab('certificates')}
            className={`mp-tab${activeTab === 'certificates' ? ' is-active' : ''}`}
          >
            Certificates <span className="mp-tab-count">{certsList.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`mp-tab${activeTab === 'orders' ? ' is-active' : ''}`}
          >
            Merch Orders <span className="mp-tab-count">{ordersList.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('payments')}
            className={`mp-tab${activeTab === 'payments' ? ' is-active' : ''}`}
          >
            Payment History <span className="mp-tab-count">{paymentsList.length}</span>
          </button>
        </div>

        {activeTab === 'all' && data.meetings && <MeetingsCard groups={data.meetings} />}
        {activeTab === 'all' && data.details?.ask && <DetailsCard details={data.details} />}
        {activeTab === 'all' && data.panel && <PanelCard panel={data.panel} />}
        {activeTab === 'all' && <FeedbackCard passes={festList} />}
        {activeTab === 'all' && !data.interview && /^(eligible|submitted)$/.test(data.recruitment?.state) && <RecruitmentCard recruitment={data.recruitment} />}
        {activeTab === 'all' && data.interview && <InterviewCard interview={data.interview} />}
        {activeTab === 'all' && data.details && !data.details.ask && <DetailsCard details={data.details} />}

        {/* Non-members see Event Passes FIRST so their slots, WhatsApp & QR are front and center */}
        {!isMember && showEvents && (
          <section>
            <h2 className="mp-card-title" style={{ marginBottom: '1rem' }}>
              <Ticket size={19} color="var(--color-iete-600)" /> My Event Passes ({festList.length})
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
                  <SiteLogo />
                </div>
                <div>
                  <div className="mp-pass-org">CBIT IETE Student Forum</div>
                  <div className="mp-pass-dept">CBIT · Hyderabad</div>
                </div>
              </div>
              {m.hqStatus === 'accepted' ? (
                <StatusPill status={m.validityStatus} />
              ) : m.hqStatus === 'rejected' ? (
                <span className="mp-status-pill mp-status-expired">HQ Rejected</span>
              ) : (
                <span className="mp-status-pill mp-status-expiring">{m.hqStatus === 'in_process' ? 'In process' : 'Awaiting IETE HQ'}</span>
              )}
            </div>

            <div className="mp-pass-mid">
              <h2 className="mp-pass-name">{p.name || 'Student Member'}</h2>
              <p className="mp-pass-plan">{m.planName}</p>
            </div>

            <div className="mp-pass-bottom">
              <div>
                <div className="mp-pass-field-label">{m.ieteMemberId ? 'IETE HQ ID' : 'ISF ID'}</div>
                <div className="mp-pass-field-val">{m.ieteMemberId || m.id}</div>
              </div>
              <div>
                <div className="mp-pass-field-label">Roll No.</div>
                <div className="mp-pass-field-val">{p.rollNo || '—'}</div>
              </div>
              <div>
                <div className="mp-pass-field-label">
                  {m.hqStatus === 'accepted' ? 'Activated On' : 'Applied On'}
                </div>
                <div className="mp-pass-field-val">
                  {formatDate(m.hqStatus === 'accepted' ? m.acceptedAt || m.takenAt : m.appliedAt || m.takenAt)}
                </div>
              </div>
              <div>
                <div className="mp-pass-field-label">
                  {m.hqStatus === 'accepted' ? 'Valid Until' : 'HQ Status'}
                </div>
                <div className="mp-pass-field-val">
                  {m.hqStatus === 'accepted'
                    ? formatDate(m.expiresAt)
                    : m.hqStatus === 'rejected'
                    ? 'Rejected'
                    : m.hqStatus === 'in_process'
                    ? 'In process'
                    : 'Pending (~1 mo)'}
                </div>
              </div>
            </div>
          </div>

          <div className="mp-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            {m.hqStatus === 'accepted' ? (
              <>
                <div>
                  <h2 className="mp-card-title">
                    <Calendar size={18} color="var(--color-iete-600)" /> Membership Validity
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
                      <div className="mp-date-label">Activated On</div>
                      <div className="mp-date-val">{formatDate(m.acceptedAt || m.takenAt)}</div>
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
              </>
            ) : m.hqStatus === 'rejected' ? (
              <div>
                <h2 className="mp-card-title">
                  <Calendar size={18} color="#dc2626" /> Application Not Approved
                </h2>
                <div className="mp-alert mp-alert-error" style={{ marginTop: '0.5rem' }}>
                  Your membership application ({m.id}) was marked as rejected after IETE Head Office
                  review.
                  {m.rejectionReason ? ` Reason: ${m.rejectionReason}` : ''}
                </div>
                <p className="mp-validity-label" style={{ marginTop: '0.85rem' }}>
                  Please visit the CBIT IETE desk at the {desk} if you have any questions or
                  need to resubmit your form.
                </p>
              </div>
            ) : (
              <div>
                <h2 className="mp-card-title">
                  <Clock size={18} color="#d97706" /> {m.hqStatus === 'in_process' ? 'In Process at IETE Head Office' : 'Awaiting IETE Head Office'}
                </h2>
                <div className="mp-validity-number" style={{ fontSize: '1.55rem', color: '#b45309' }}>
                  {m.hqStatus === 'in_process' ? 'In Process' : 'Applied · Pending Approval'}
                </div>
                <div className="mp-validity-label" style={{ marginTop: '0.5rem', lineHeight: 1.55 }}>
                  Your payment is verified and your application was recorded on{' '}
                  <strong>{formatDate(m.appliedAt || m.takenAt)}</strong>.{' '}
                  {m.hqStatus === 'in_process' && <>It is in process since <strong>{formatDate(m.processingAt)}</strong>. </>}
                  IETE Head Office usually
                  takes about <strong>1 month</strong> to send back the official hard-copy approval.
                  Once accepted by the coordinators, your Active Member pass, validity countdown, and
                  Membership Certificate will unlock here automatically.
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Personal & Payment Details */}
        <section className="mp-card">
          <h2 className="mp-card-title">
            <User size={18} color="var(--color-iete-600)" /> Personal &amp; Membership Details
          </h2>
          <div className="mp-details-grid">
            <AccountDetailsFields
              outdated={data.outdated}
              account={data.studentAccount || { email: p.email, rollNo: p.rollNo, isCbitStudent: data.isCbitStudent }}
              onUpdated={loadMember}
            />
            <div className="mp-detail-item">
              <div className="mp-detail-label">Full Name</div>
              <div className="mp-detail-value">{p.name || '—'}</div>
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
            {p.section && (
              <div className="mp-detail-item">
                <div className="mp-detail-label">Section</div>
                <div className="mp-detail-value">{p.section}</div>
              </div>
            )}
            {p.college && (
              <div className="mp-detail-item">
                <div className="mp-detail-label">College</div>
                <div className="mp-detail-value">{p.college}</div>
              </div>
            )}
            {p.officialEmail && (
              <div className="mp-detail-item">
                <div className="mp-detail-label">Official Email</div>
                <div className="mp-detail-value">{p.officialEmail}</div>
              </div>
            )}
            {p.fatherName && (
              <div className="mp-detail-item">
                <div className="mp-detail-label">Father&apos;s Name</div>
                <div className="mp-detail-value">{p.fatherName}</div>
              </div>
            )}
            {p.dob && (
              <div className="mp-detail-item">
                <div className="mp-detail-label">Date of Birth</div>
                <div className="mp-detail-value">{formatDate(p.dob)}</div>
              </div>
            )}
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
                {m.cardIssued ? 'Issued' : `Pending pickup at ${desk}`}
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
                  ? 'Offline (IETE desk)'
                  : m.paymentMode === 'simulator'
                  ? 'Test Mode'
                  : m.paymentMode === 'imported'
                  ? 'Paid outside the website'
                  : 'Razorpay Online'}
              </div>
            </div>
          </div>
          <SavedProfileEditor profile={p} onUpdated={loadMember} />
        </section>

        {/* Plan Perks */}
        {(m.perks || []).map((perk) => String(perk ?? '').trim()).filter(Boolean).length > 0 && (
          <section className="mp-card mp-no-print">
            <h2 className="mp-card-title">
              <CreditCard size={18} color="var(--color-iete-600)" /> Included Plan Benefits
            </h2>
            <ul className="mp-perks">
              {m.perks
                .map((perk) => String(perk ?? '').trim())
                .filter(Boolean)
                .map((perk) => (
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
            <TextBlock as="h2" className="mp-card-title">
              Past Membership Records
            </TextBlock>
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
              <Ticket size={19} color="var(--color-iete-600)" /> My Event Passes ({festList.length})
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

        {/* Certificates Section */}
        {showCertificates && (
          <section className="mp-card mp-no-print">
            <h2 className="mp-card-title">
              <Award size={19} color="var(--color-iete-600)" /> My Certificates ({certsList.length})
            </h2>
            {certsList.length === 0 && lockedCerts.length > 0 ? null : certsList.length === 0 ? (
              <div className="mp-empty">
                No certificates issued yet. Event participation certificates appear here automatically
                once you check in at an event or an organizer issues them.
              </div>
            ) : (
              <div className="mp-cert-grid">
                {certsList.map((cert) => (
                  <div key={cert.id} className="mp-cert-card">
                    <div className="mp-cert-top">
                      <span className="mp-cert-badge">{cert.badge}</span>
                      <Award size={20} color="#c59b27" />
                    </div>
                    <div>
                      <div className="mp-cert-title">{cert.title}</div>
                      <div className="mp-cert-sub">{cert.subtitle}</div>
                      <div className="mp-cert-meta">
                        {cert.id} · Issued {formatDate(cert.issuedAt)}
                      </div>
                    </div>
                    <div className="mp-cert-actions">
                      <button
                        type="button"
                        onClick={() => setPreviewCert(cert)}
                        className="mp-btn mp-btn-primary mp-btn-sm"
                      >
                        <Download size={14} /> View &amp; Download
                      </button>
                      {cert.fileUrl && (
                        <a
                          href={cert.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mp-btn mp-btn-outline mp-btn-sm"
                        >
                          <ExternalLink size={14} /> Official File
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {lockedCerts.length > 0 && (
              <ul className="mp-fb-list mp-fb-locked">
                {lockedCerts.map((f) => (
                  <li key={f.id}>
                    <span><Lock size={14} aria-hidden="true" /> Your certificate for <strong>{f.eventName}</strong> opens after your feedback.</span>
                    <Link to={feedbackAddress(f.feedback.eventId)} className="mp-btn mp-btn-outline mp-btn-sm">Give feedback <ArrowRight size={14} /></Link>
                  </li>
                ))}
              </ul>
            )}
            {pendingCerts.length > 0 && (
              <div className="mp-cert-pending">
                <strong>Pending after attendance/completion:</strong>{' '}
                {pendingCerts.map((c) => c.eventName).join(', ')}. Certificates appear automatically
                once your entry is checked in or issued by the organizers.
              </div>
            )}
          </section>
        )}

        {/* Linked Merch Orders */}
        {showOrders && (
          <section className="mp-card mp-no-print">
            <h2 className="mp-card-title">
              <ShoppingBag size={18} color="var(--color-iete-600)" /> My Merch Orders ({ordersList.length})
            </h2>
            {ordersList.length === 0 ? (
              <div className="mp-empty">
                No merch orders yet.{' '}
                <Link to="/vault" className="mp-text-btn">
                  Visit the IETE Vault →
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

        {/* Payment History Section */}
        {showPayments && (
          <section className="mp-card mp-no-print">
            <div className="mp-section-head">
              <h2 className="mp-card-title" style={{ margin: 0 }}>
                <Receipt size={19} color="var(--color-iete-600)" /> Payment History ({paymentsList.length})
              </h2>
              {paymentsList.length > 0 && (
                <button
                  type="button"
                  onClick={() => exportPaymentsCsv(paymentsList)}
                  className="mp-qr-download"
                >
                  <FileDown size={14} /> Export CSV
                </button>
              )}
            </div>

            {paymentsList.length > 0 && (
              <div className="mp-pay-summary">
                <div className="mp-pay-stat">
                  <div className="mp-pay-stat-label">Total Paid</div>
                  <div className="mp-pay-stat-val">{formatInr(paymentSummary.totalPaid)}</div>
                </div>
                <div className="mp-pay-stat">
                  <div className="mp-pay-stat-label">Successful</div>
                  <div className="mp-pay-stat-val">{paymentSummary.paidCount}</div>
                </div>
                <div className="mp-pay-stat">
                  <div className="mp-pay-stat-label">Pending</div>
                  <div className="mp-pay-stat-val">{paymentSummary.pendingCount}</div>
                </div>
              </div>
            )}

            {paymentSummary.pendingCount > 0 && (
              <div className="mp-alert mp-alert-error" style={{ marginBottom: '1rem' }}>
                If money was deducted for a pending payment, please visit the IETE desk at the ECE
                Block with your Reference ID so coordinators can verify it.
              </div>
            )}

            {paymentsList.length === 0 ? (
              <div className="mp-empty">No payment records found yet.</div>
            ) : (
              <div className="mp-pay-wrap">
                <table className="mp-pay-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Item / Event</th>
                      <th>Reference &amp; Mode</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Amount</th>
                      <th style={{ textAlign: 'right' }}>Receipt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paymentsList.map((pay) => {
                      const isDone = pay.status === 'paid' || pay.status === 'confirmed';
                      return (
                        <tr key={`${pay.category}-${pay.id}`}>
                          <td className="mp-pay-nowrap">{formatDate(pay.createdAt)}</td>
                          <td>
                            <div className="mp-pay-cat">{pay.categoryLabel}</div>
                            <div className="mp-pay-title">{pay.title}</div>
                            {pay.subtitle && <div className="mp-pay-sub">{pay.subtitle}</div>}
                          </td>
                          <td>
                            <div className="mp-detail-mono">{pay.id}</div>
                            <div className="mp-pay-sub">
                              {paymentModeLabel(pay.paymentMode, pay.amount)}
                              {pay.paymentId ? ` · ${pay.paymentId}` : ''}
                            </div>
                          </td>
                          <td>
                            <span
                              className={`mp-status-pill ${
                                isDone
                                  ? 'mp-status-active'
                                  : pay.status === 'cancelled'
                                  ? 'mp-status-expired'
                                  : 'mp-status-expiring'
                              }`}
                            >
                              {paymentStatusLabel(pay.status)}
                            </span>
                          </td>
                          <td className="mp-pay-amount mp-pay-nowrap">
                            {pay.amount === 0 ? 'Free' : formatInr(pay.amount)}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {isDone ? (
                              <button
                                type="button"
                                onClick={() => downloadPaymentReceipt(pay, p)}
                                className="mp-qr-download"
                              >
                                <Download size={13} /> Receipt
                              </button>
                            ) : (
                              <span className="mp-pay-sub">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        <p className="mp-auth-desc mp-no-print">
          Something missing? This page shows everything registered with <strong>{p.email}</strong>.{' '}
          {t('shared.portal.help')}
        </p>

        {/* Personal & Account Details for Non-Members */}
        {!isMember && activeTab === 'all' && (
          <section className="mp-card">
            <h2 className="mp-card-title">
              <User size={18} color="var(--color-iete-600)" /> Personal &amp; Membership Details
            </h2>
            <div className="mp-details-grid">
              <AccountDetailsFields
                outdated={data.outdated}
                account={data.studentAccount || { email: p.email, rollNo: p.rollNo, isCbitStudent: data.isCbitStudent }}
                onUpdated={loadMember}
              />
              {p.name && (
                <div className="mp-detail-item">
                  <div className="mp-detail-label">Full Name</div>
                  <div className="mp-detail-value">{p.name}</div>
                </div>
              )}
              {p.phone && (
                <div className="mp-detail-item">
                  <div className="mp-detail-label">Phone / WhatsApp</div>
                  <div className="mp-detail-value">{p.phone}</div>
                </div>
              )}
              {p.college && (
                <div className="mp-detail-item">
                  <div className="mp-detail-label">College</div>
                  <div className="mp-detail-value">{p.college}</div>
                </div>
              )}
              {(p.year || p.branch || p.section) && (
                <div className="mp-detail-item">
                  <div className="mp-detail-label">Academics</div>
                  <div className="mp-detail-value">
                    {[p.year, p.branch, p.section && `Sec ${p.section}`].filter(Boolean).join(' · ')}
                  </div>
                </div>
              )}
              {p.officialEmail && (
                <div className="mp-detail-item">
                  <div className="mp-detail-label">Official Email</div>
                  <div className="mp-detail-value">{p.officialEmail}</div>
                </div>
              )}
            </div>
            <SavedProfileEditor profile={p} onUpdated={loadMember} />
          </section>
        )}

        {/* Subtle Membership CTA — shown only for non-member CBIT students */}
        {!isMember && data.isCbitStudent && (
          <div className="mp-join-banner mp-no-print">
            <div>
              <TextBlock as="h3" className="mp-join-title">
                {t('shared.portal.joinTitle')}
              </TextBlock>
              <TextBlock as="p" className="mp-join-desc">
                {t('shared.portal.joinText')}
              </TextBlock>
            </div>
            <Link to="/membership" className="mp-btn mp-btn-primary">
              {t('shared.portal.joinButton')} <ArrowRight size={15} />
            </Link>
          </div>
        )}
      </div>

      {previewCert && (
        <CertificateModal cert={previewCert} onClose={() => setPreviewCert(null)} />
      )}
    </div>
  );
}
