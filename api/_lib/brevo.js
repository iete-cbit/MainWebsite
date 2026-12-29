/**
 * Transactional email helper using Brevo REST API (zero extra dependencies).
 *
 * Env vars:
 *   BREVO_API_KEY         – from Brevo → SMTP & API → API Keys (starts with xkeysib-...)
 *   BREVO_SENDER_EMAIL    – verified sender email in Brevo (e.g. cbitietestudentforum@gmail.com)
 *   ADMIN_RECOVERY_EMAIL  – where admin reset OTPs & security alerts are sent
 *   ADMIN_NOTIFY_EMAIL    – optional separate inbox for order/member/fest alerts
 *                           (defaults to ADMIN_RECOVERY_EMAIL → BREVO_SENDER_EMAIL)
 */
import { httpError } from './http.js';
import { getPublished, mergeWithDefaults } from './content.js';
import { asItIsNow } from '../../src/utils/current.js';
import { makeText } from '../../src/utils/siteText.js';

const apiKey = () => process.env.BREVO_API_KEY || '';
const senderEmail = () =>
  process.env.BREVO_SENDER_EMAIL || process.env.ADMIN_RECOVERY_EMAIL || 'cbitietestudentforum@gmail.com';
const senderName = () => process.env.BREVO_SENDER_NAME || 'CBIT IETE Student Forum';

export const recoveryEmail = () =>
  process.env.ADMIN_RECOVERY_EMAIL || process.env.BREVO_SENDER_EMAIL || 'cbitietestudentforum@gmail.com';

export const notifyEmail = () =>
  process.env.ADMIN_NOTIFY_EMAIL || recoveryEmail();

export function brevoConfigured() {
  return Boolean(apiKey() && senderEmail());
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInr(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`;
}

/** Texts from Admin → Pages → Other texts. */
async function siteTexts() {
  const { content } = await getPublished().catch(() => ({ content: mergeWithDefaults() }));
  return { t: makeText(content), desk: content.siteDetails.desk, content };
}

/** Typed text inside an email. */
const typed = (text) =>
  `<p style="font-size:14px;color:#475569;line-height:1.6;margin:0 0 12px;">${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;

function emailShell(title, bodyHtml, lastLine = 'Chaitanya Bharathi Institute of Technology, Hyderabad') {
  return `
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#05053a;background:#ffffff;border:1px solid #e3e7ff;border-radius:14px;">
      <div style="border-bottom:2px solid #0304d2;padding-bottom:12px;margin-bottom:18px;">
        <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#64748b;font-weight:700;">CBIT IETE Student Forum</div>
        <h2 style="margin:4px 0 0;color:#0304d2;font-size:20px;">${escapeHtml(title)}</h2>
      </div>
      ${bodyHtml}
      <div style="margin-top:24px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
        ${escapeHtml(lastLine)}
      </div>
    </div>
  `;
}

function detailRows(rows) {
  return `
    <table style="width:100%;border-collapse:collapse;font-size:13px;margin:14px 0;">
      ${rows
        .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
        .map(
          ([label, value]) => `
            <tr>
              <td style="padding:7px 10px 7px 0;color:#64748b;border-bottom:1px solid #f1f5f9;width:38%;vertical-align:top;">${escapeHtml(label)}</td>
              <td style="padding:7px 0;color:#05053a;font-weight:600;border-bottom:1px solid #f1f5f9;">${escapeHtml(value)}</td>
            </tr>
          `
        )
        .join('')}
    </table>
  `;
}

/** → the id of the message at Brevo, or true. */
export async function sendBrevoEmail({ to, subject, htmlContent, textContent, replyTo }) {
  if (!brevoConfigured()) {
    throw httpError(
      503,
      'Email recovery is not configured yet. Add BREVO_API_KEY and BREVO_SENDER_EMAIL in Render Environment Variables.'
    );
  }

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey(),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: senderName(), email: senderEmail() },
      to: [{ email: to }],
      ...(replyTo ? { replyTo: { email: replyTo } } : {}),
      subject,
      htmlContent,
      textContent,
    }),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw httpError(502, data?.message || `Brevo email error (${res.status}).`);
  }
  const { messageId } = await res.json().catch(() => ({}));
  return messageId || true;
}

async function sendSafe(opts) {
  if (!brevoConfigured() || !opts.to) return false;
  try {
    return await sendBrevoEmail(opts);
  } catch (err) {
    console.error('[brevo]', err?.message || err);
    return false;
  }
}

export async function sendResetOtpEmail({ code, expiresMinutes = 10 }) {
  const to = recoveryEmail();
  const subject = 'CBIT IETE Admin — Password Reset Code';
  const textContent = `Your CBIT IETE Admin password reset code is: ${code}\n\nThis code expires in ${expiresMinutes} minutes. If you did not request this, ignore this email.`;
  const htmlContent = emailShell(
    'Admin Password Reset Code',
    `
      <p style="font-size:14px;color:#475569;line-height:1.6;margin:0 0 18px;">
        Use the 6-digit code below to reset your admin panel password. It expires in <strong>${expiresMinutes} minutes</strong>.
      </p>
      <div style="font-size:28px;font-weight:800;letter-spacing:0.3em;text-align:center;background:#f3f5ff;border:1px solid #c5ccff;border-radius:12px;padding:16px;color:#0304d2;margin-bottom:18px;">
        ${escapeHtml(code)}
      </div>
      <p style="font-size:12px;color:#64748b;margin:0;">
        If you did not request a password reset, you can safely ignore this email.
      </p>
    `
  );
  return sendBrevoEmail({ to, subject, htmlContent, textContent });
}

export async function sendMemberOtpEmail({ to, name, code, expiresMinutes = 10, purpose = 'Student Login' }) {
  const subject = `CBIT IETE — ${purpose}`;
  const greeting = name ? `Hi ${name},` : 'Hello,';
  const textContent = `${greeting}\n\nYour 6-digit CBIT IETE ${purpose} code is: ${code}\n\nThis code expires in ${expiresMinutes} minutes. If you did not request this, you can safely ignore this email.`;
  const htmlContent = emailShell(
    purpose,
    `
      <p style="font-size:14px;color:#475569;line-height:1.6;margin:0 0 18px;">
        ${escapeHtml(greeting)} use the 6-digit code below to complete your CBIT IETE ${purpose}. It expires in <strong>${expiresMinutes} minutes</strong>.
      </p>
      <div style="font-size:28px;font-weight:800;letter-spacing:0.3em;text-align:center;background:#f3f5ff;border:1px solid #c5ccff;border-radius:12px;padding:16px;color:#0304d2;margin-bottom:18px;">
        ${escapeHtml(code)}
      </div>
      <p style="font-size:12px;color:#64748b;margin:0;">
        If you did not request this login code, you can safely ignore this email.
      </p>
    `
  );
  return sendBrevoEmail({ to, subject, htmlContent, textContent });
}

export async function sendPasswordChangedAlert({ via }) {
  if (!brevoConfigured()) return false;
  const to = recoveryEmail();
  const when = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const subject = 'CBIT IETE Admin — Password Changed';
  const textContent = `Your CBIT IETE Admin password was changed (${via}) on ${when} IST. All previous sessions have been logged out.\n\nIf this wasn't you, use "Forgot password?" on /admin right away to reclaim access.`;
  const htmlContent = emailShell(
    'Admin Password Changed',
    `
      <p style="font-size:14px;color:#475569;line-height:1.6;margin:0 0 12px;">
        The CBIT IETE Admin password was changed via <strong>${escapeHtml(via)}</strong> on <strong>${escapeHtml(when)} IST</strong>.
        All other signed-in devices have been logged out.
      </p>
      <p style="font-size:13px;color:#dc2626;margin:0;">
        If this was not you, open <strong>/admin</strong> and click <strong>Forgot password?</strong> immediately to reset it.
      </p>
    `
  );
  return sendSafe({ to, subject, htmlContent, textContent });
}

/**
 * Sends instant confirmation email to the buyer/student AND alert email to the club
 * for paid Merch orders, ISF Memberships, and paid/free Fest registrations.
 * Never throws so a slow/failed email cannot break checkout or payment confirmation.
 */
export async function sendRecordConfirmationEmails(saved) {
  if (!brevoConfigured() || !saved) return false;
  const { t, desk, content } = await siteTexts();
  const record = asItIsNow(saved, content);
  const clubTo = notifyEmail();
  const studentEmail = record.customer?.email || record.leader?.email || '';
  const testTag = record.paymentMode === 'simulator' ? '[TEST] ' : '';

  const jobs = [];
  const words = { id: record.id, event: record.eventName || '' };
  const lastLine = t('shared.email.signature');

  if (record.kind === 'merch') {
    const items = (record.lines || []).map((l) => `${l.title} (${l.size}, ${l.color}) × ${l.qty} — ${formatInr(l.lineTotal ?? l.price * l.qty)}`);
    const itemsHtml = items.length
      ? `<ul style="margin:10px 0;padding-left:18px;font-size:13px;color:#334155;">${items.map((i) => `<li style="margin:4px 0;">${escapeHtml(i)}</li>`).join('')}</ul>`
      : '';
    const rows = [
      ['Order ID', record.id],
      ['Print Name', record.printDetails?.name || record.customer?.name],
      ['Print Roll No', record.printDetails?.rollNo || record.customer?.rollNo],
      ['EB Post', record.ebMember?.role || ''],
      ['Email', record.customer?.email],
      ['Phone', record.customer?.phone],
      ['Discount', record.discount > 0 ? `-${formatInr(record.discount)}` : ''],
      ['Total Paid', formatInr(record.amount)],
      ['Payment ID', record.paymentId],
      ['Pickup', `CBIT ${desk} — IETE Desk`],
    ];
    const itemsText = items.map((i) => `- ${i}`).join('\n');

    if (studentEmail) {
      jobs.push(
        sendSafe({
          to: studentEmail,
          subject: `${testTag}${t('shared.email.orderSubject', words)}`,
          textContent: `${t('shared.email.orderText', words)}\n\nOrder ID: ${record.id}\nTotal Paid: ${formatInr(record.amount)}\nPayment ID: ${record.paymentId}\n\nItems:\n${itemsText}`,
          htmlContent: emailShell(
            'Merch Order Confirmed',
            `${typed(t('shared.email.orderText', words))}${itemsHtml}${detailRows(rows)}`,
            lastLine
          ),
        })
      );
    }

    jobs.push(
      sendSafe({
        to: clubTo,
        replyTo: studentEmail || undefined,
        subject: `${testTag}New Merch Order: ${record.id} (${formatInr(record.amount)})`,
        textContent: `New CBIT IETE Merch order paid!\n\nOrder ID: ${record.id}\nCustomer: ${record.customer?.name || record.customer?.rollNo} (${record.customer?.rollNo})\nEmail: ${studentEmail}\nPhone: ${record.customer?.phone || '-'}\nTotal: ${formatInr(record.amount)}\nPayment ID: ${record.paymentId}\n\nItems:\n${itemsText}\n\nView in /admin → Merch orders.`,
        htmlContent: emailShell(
          'New Merch Order Received',
          `<p style="font-size:14px;color:#475569;margin:0 0 10px;">A student just completed a merch order on the website. Open <strong>/admin → Merch orders</strong> to manage pickup.</p>${itemsHtml}${detailRows(rows)}`
        ),
      })
    );
  } else if (record.kind === 'membership') {
    const rows = [
      ['ISF Member ID', record.id],
      ['Name', record.customer?.name],
      ['Roll No', record.customer?.rollNo],
      ['Branch / Year', [record.customer?.branch, record.customer?.year].filter(Boolean).join(' · ')],
      ['Primary Wing', record.customer?.wing],
      ['T-Shirt Size', record.customer?.tshirtSize],
      ['Plan', record.planName],
      ['Amount Paid', record.amount > 0 ? formatInr(record.amount) : 'Offline'],
      ['Payment ID', record.paymentId],
      ['Email', record.customer?.email],
      ['Phone', record.customer?.phone],
    ];

    if (studentEmail) {
      jobs.push(
        sendSafe({
          to: studentEmail,
          subject: `${testTag}${t('shared.email.memberSubject', words)}`,
          textContent: `${t('shared.email.memberText', words)}\n\nISF ID: ${record.id}\nPlan: ${record.planName}\nAmount: ${formatInr(record.amount)}\nPayment ID: ${record.paymentId}\nPrimary Wing: ${record.customer?.wing || '-'}`,
          htmlContent: emailShell(
            'Welcome to CBIT IETE-ISF',
            `${typed(t('shared.email.memberText', words))}${detailRows(rows)}`,
            lastLine
          ),
        })
      );
    }

    jobs.push(
      sendSafe({
        to: clubTo,
        replyTo: studentEmail || undefined,
        subject: `${testTag}New membership application: ${record.customer?.name || record.id} (${record.customer?.rollNo || ''})`,
        textContent: `New membership application, waiting for IETE headquarters.\n\nID: ${record.id}\nName: ${record.customer?.name}\nRoll No: ${record.customer?.rollNo}\nPlan: ${record.planName}\nAmount: ${formatInr(record.amount)}\nPayment ID: ${record.paymentId}\n\nView in /admin → Membership applications.`,
        htmlContent: emailShell(
          'New Membership Application',
          `<p style="font-size:14px;color:#475569;margin:0 0 10px;">A student paid and applied for IETE-ISF membership. When IETE headquarters decides, record it in <strong>/admin → Membership applications</strong>.</p>${detailRows(rows)}`
        ),
      })
    );
  } else if (record.kind === 'fest') {
    const teammates = (record.teammates || []).join(', ');
    const rows = [
      ['Pass Code', record.id],
      ['Event', record.eventName],
      ['Date / Venue', [record.eventDate, record.venue].filter(Boolean).join(' · ')],
      ['Track', record.track],
      ['Team Name', record.teamName],
      ['Leader', `${record.leader?.name || ''} (${record.leader?.rollNo || ''})`],
      ['Teammates', teammates],
      ['College', record.college],
      ['ISF Waiver', record.isIsfMember ? `Yes (${record.isfMemberId}${record.waiverVerified ? ' · verified' : ' · check ID'})` : 'No'],
      ['Fee Paid', record.amount === 0 ? 'FREE (ISF Waiver)' : formatInr(record.amount)],
      ['Payment ID', record.paymentId],
      ['Phone', record.leader?.phone],
    ];

    if (studentEmail) {
      jobs.push(
        sendSafe({
          to: studentEmail,
          subject: `${testTag}${t('shared.email.festSubject', words)}`,
          textContent: `${t('shared.email.festText', words)}\n\nPass Code: ${record.id}\nEvent: ${record.eventName}\nDate: ${record.eventDate || '-'}\nVenue: ${record.venue || '-'}\nTeam: ${record.teamName}\nTrack: ${record.track || '-'}\nFee: ${record.amount === 0 ? 'FREE (ISF Waiver)' : formatInr(record.amount)}`,
          htmlContent: emailShell(
            'Fest Registration Confirmed',
            `${typed(t('shared.email.festText', words))}${detailRows(rows)}`,
            lastLine
          ),
        })
      );
    }

    jobs.push(
      sendSafe({
        to: clubTo,
        replyTo: studentEmail || undefined,
        subject: `${testTag}New Fest Registration: ${record.eventName} — ${record.teamName}`,
        textContent: `New fest registration received!\n\nPass: ${record.id}\nEvent: ${record.eventName}\nTeam: ${record.teamName}\nLeader: ${record.leader?.name} (${record.leader?.rollNo})\nFee: ${record.amount === 0 ? 'FREE (ISF Waiver)' : formatInr(record.amount)}\n\nView in /admin → Fest registrations.`,
        htmlContent: emailShell(
          'New Fest Registration',
          `<p style="font-size:14px;color:#475569;margin:0 0 10px;">A team just registered on the website. Open <strong>/admin → Fest registrations</strong> to manage check-in.</p>${detailRows(rows)}`
        ),
      })
    );
  }

  if (record.kind === 'topup') {
    const rows = [
      ['ISF Member ID', record.membershipId],
      ['Name', record.customer?.name],
      ['Roll No', record.customer?.rollNo],
      ['Plan now', record.planName],
      ['Amount Paid', formatInr(record.amount)],
      ['Payment ID', record.paymentId],
    ];
    const plain = rows.map(([label, value]) => `${label}: ${value || '-'}`).join('\n');
    const send = (to, subject, title, text, more) =>
      jobs.push(sendSafe({ to, subject: `${testTag}${subject}`, textContent: `${text}\n\n${plain}`, htmlContent: emailShell(title, `${typed(text)}${detailRows(rows)}`, lastLine), ...more }));
    if (studentEmail) send(studentEmail, 'Your membership fee is complete', 'Membership Fee Complete', 'We received the rest of your membership fee. Your Student Portal is open again.');
    send(clubTo, `Rest of a membership fee paid: ${record.customer?.name || record.membershipId} (${record.customer?.rollNo || ''})`, 'Rest of a Membership Fee Paid', 'A member paid the difference for the right plan. The membership was updated.', { replyTo: studentEmail || undefined });
  }

  await Promise.allSettled(jobs);
  return true;
}

/** Sends an instant club alert when a student submits a message or profile request. */
export async function sendInboxNotification(record) {
  if (!brevoConfigured() || !record) return false;
  const clubTo = notifyEmail();

  if (record.kind === 'message') {
    const { label, title } = {
      seat: { label: 'Reserve Seat', title: 'New Seat Reservation' },
      join: {
        label: record.pitchMode === 'pitch' ? 'Pitch a Project' : 'Join a Wing',
        title: record.pitchMode === 'pitch' ? 'New Project Pitch' : 'New Wing Join Request',
      },
    }[record.category] || { label: 'Chat with a Student', title: 'New Student Message' };
    const linkList = Array.isArray(record.links) ? record.links : [];
    const fileList = Array.isArray(record.attachments) ? record.attachments : [];
    const linksText = linkList.length ? `\n\nLinks:\n${linkList.map((l) => `- ${l.label}: ${l.url}`).join('\n')}` : '';
    const filesText = fileList.length ? `\n\nAttachments:\n${fileList.map((f) => `- ${f.fileName}`).join('\n')}` : '';
    const linksHtml = linkList.length
      ? `<div style="margin-top:12px;"><div style="font-size:12px;font-weight:700;color:#334155;margin-bottom:4px;">Links</div>${linkList
          .map((l) => `<div style="font-size:12px;margin:2px 0;"><a href="${escapeHtml(l.url)}" style="color:#0304d2;">${escapeHtml(l.label || l.url)}</a></div>`)
          .join('')}</div>`
      : '';
    const filesHtml = fileList.length
      ? `<div style="margin-top:10px;"><div style="font-size:12px;font-weight:700;color:#334155;margin-bottom:4px;">Attachments (${fileList.length})</div><div style="font-size:12px;color:#475569;">${fileList
          .map((f) => escapeHtml(f.fileName))
          .join(' · ')} — open in /admin → Inbox to download</div></div>`
      : '';
    return sendSafe({
      to: clubTo,
      subject: `${title}: ${record.projectTitle || record.personName || 'CBIT IETE'} — ${record.senderName}`,
      textContent: `New request from ${label}:\n\nWing/To: ${record.personName || 'General'}${record.projectTitle ? `\nProject: ${record.projectTitle}` : ''}\nFrom: ${record.senderName}${record.rollNo ? `\nRoll No: ${record.rollNo}` : ''}${record.college ? `\nCollege: ${record.college}` : ''}${record.teamMembers ? `\nTeam: ${record.teamMembers}` : ''}\nContact: ${record.senderContact}\nTopic: ${record.topic || '-'}\n\n${record.message}${linksText}${filesText}\n\nView in /admin → Inbox.`,
      htmlContent: emailShell(
        title,
        `<p style="font-size:14px;color:#475569;margin:0 0 10px;">Someone submitted a request via <strong>${label}</strong>. Open <strong>/admin → Inbox</strong> to review.</p>${detailRows([
          ['Wing / To', record.personName || 'General'],
          ['Project Title', record.projectTitle],
          ['From', record.senderName],
          ['Roll No', record.rollNo],
          ['College', record.college],
          ['Team', record.teamMembers],
          ['Contact', record.senderContact],
          ['Topic', record.topic],
        ])}<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;font-size:13px;color:#1e293b;white-space:pre-wrap;">${escapeHtml(record.message)}</div>${linksHtml}${filesHtml}`
      ),
    });
  }

  if (record.kind === 'profile') {
    return sendSafe({
      to: clubTo,
      replyTo: record.email || undefined,
      subject: `New Directory Profile Request: ${record.name} (${record.roleType})`,
      textContent: `New Alumni / Core profile request:\n\nName: ${record.name}\nType: ${record.roleType}\nBatch: ${record.batch}\nRole: ${record.title}\nWing: ${record.wing}\n\nReview and approve in /admin → Inbox.`,
      htmlContent: emailShell(
        'New Profile Request',
        `<p style="font-size:14px;color:#475569;margin:0 0 10px;">Someone requested to be added to the <strong>Chat with a Student</strong> directory. Review in <strong>/admin → Inbox</strong>.</p>${detailRows([
          ['Name', record.name],
          ['Type', record.roleType],
          ['Batch', record.batch],
          ['Role', record.title],
          ['Wing', record.wing],
          ['Email', record.email],
          ['Bio', record.bio],
        ])}`
      ),
    });
  }

  return false;
}

/** Sends a friendly status email when an admin marks a membership application Accepted or Rejected by IETE HQ. */
export async function sendMembershipDecisionEmail(saved, { decision, acceptedAt, expiresAt, ieteMemberId, reason } = {}) {
  const to = String(saved?.customer?.email || '').trim();
  if (!brevoConfigured() || !to) return false;

  const fmtDate = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
      ? '—'
      : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const { t, desk, content } = await siteTexts();
  const rec = asItIsNow(saved, content);
  const lastLine = t('shared.email.signature');

  if (decision === 'accepted') {
    const words = { id: ieteMemberId || rec.id };
    return sendSafe({
      to,
      subject: t('shared.email.acceptedSubject', words),
      textContent: `Hi ${rec.customer?.name || 'Student'},\n\n${t('shared.email.acceptedText', words)}\n\nApplication ID: ${rec.id}${ieteMemberId ? `\nIETE HQ Member ID: ${ieteMemberId}` : ''}\nPlan: ${rec.planName || 'IETE-ISF Membership'}\nActivated On: ${fmtDate(acceptedAt)}\nValid Until: ${fmtDate(expiresAt)}\n\nSign in at your Student & Member Portal (/login) to view your digital pass and Membership Certificate.`,
      htmlContent: emailShell(
        'Your Membership is Now Active',
        `<p style="font-size:14px;color:#334155;margin:0 0 12px;">Hi <strong>${escapeHtml(rec.customer?.name || 'Student')}</strong>,</p>${typed(t('shared.email.acceptedText', words))}${detailRows([
          ['Application ID', rec.id],
          ['IETE HQ Member ID', ieteMemberId],
          ['Plan', rec.planName || 'IETE-ISF Membership'],
          ['Activated On', fmtDate(acceptedAt)],
          ['Valid Until', fmtDate(expiresAt)],
        ])}<p style="font-size:13px;color:#475569;margin:12px 0 0;">Sign in to the <strong>Student &amp; Member Portal (/login)</strong> to download your digital pass and official Membership Certificate.</p>`,
        lastLine
      ),
    });
  }

  return sendSafe({
    to,
    subject: `Update on your CBIT IETE-ISF Membership Application (${rec.id})`,
    textContent: `Hi ${rec.customer?.name || 'Student'},\n\nYour IETE-ISF membership application (${rec.id}) was not accepted by the IETE Head Office.${reason ? `\nReason: ${reason}` : ''}\n\nPlease visit the CBIT IETE desk at the ${desk} if you have questions or need to resubmit.`,
    htmlContent: emailShell(
      'Membership Application Update',
      `<p style="font-size:14px;color:#334155;margin:0 0 12px;">Hi <strong>${escapeHtml(rec.customer?.name || 'Student')}</strong>, your IETE-ISF membership application (<strong>${escapeHtml(rec.id)}</strong>) was marked as rejected following Head Office review.</p>${reason ? detailRows([['Reason', reason]]) : ''}<p style="font-size:13px;color:#475569;margin:12px 0 0;">Please visit the CBIT IETE desk at the ${escapeHtml(desk)} or reply to this email for help.</p>`,
      lastLine
    ),
  });
}

/** Tells an applicant when their Executive Board interview is and where to join it. `was` is the time they were told before. */
export async function sendInterviewInviteEmail(rec, { when, was = '', minutes, round, portalUrl, canMove = false }) {
  const to = String(rec?.customer?.email || '').trim();
  if (!brevoConfigured() || !to) return false;
  const name = rec.customer?.name || 'Student';
  const mayMove = canMove ? 'Some interviews are over early and some take longer, so your time can still change. Your dashboard always shows the present one, and we email you when it changes a lot.' : '';
  return sendSafe({
    to,
    subject: `${was ? 'New time for your' : 'Your'} CBIT IETE-ISF Executive Board interview: ${when}`,
    textContent: `Hi ${name},\n\n${was ? `The time of your Executive Board interview (${round}) has changed. Please ignore the earlier time.` : `Thank you for sending the Executive Board recruitment form. Your interview (${round}) is a live video call.`}\n\n${was ? `Earlier time: ${was}\nNew time` : 'When'}: ${when} (India time)\nLength: about ${minutes} minutes\n\nHow to join: sign in to the Student Portal (${portalUrl}) with this email. An "Enter waiting room" button appears there when the first interview of that day starts, so you can come in early. Be there 10 minutes before your time at the latest, and stay until the panel lets you in. Use a phone or laptop with a camera and microphone, from a quiet place.\n\n${mayMove && `${mayMove}\n\n`}If you cannot make this time, reply to this email.`,
    htmlContent: emailShell(
      was ? 'Your Interview Has a New Time' : 'Your Executive Board Interview',
      `<p style="font-size:14px;color:#334155;margin:0 0 12px;">Hi <strong>${escapeHtml(name)}</strong>, ${was ? 'the time of your Executive Board interview has changed. Please ignore the earlier time.' : 'thank you for sending the Executive Board recruitment form. Your interview is a <strong>live video call</strong>.'}</p>${detailRows([
        ['Round', round],
        ...(was ? [['Earlier time', was]] : []),
        [was ? 'New time (India time)' : 'When (India time)', when],
        ['Length', `About ${minutes} minutes`],
      ])}<p style="font-size:13px;color:#475569;margin:12px 0 0;">Sign in to the <a href="${escapeHtml(portalUrl)}" style="color:#0304d2;font-weight:600;">Student Portal</a> with this email. An <strong>Enter waiting room</strong> button appears there when the first interview of that day starts, so you can come in early. Be there 10 minutes before your time at the latest, and stay until the panel lets you in. Use a phone or laptop with a camera and microphone, from a quiet place.</p>${mayMove && `<p style="font-size:13px;color:#475569;margin:10px 0 0;">${mayMove}</p>`}<p style="font-size:13px;color:#475569;margin:10px 0 0;">If you cannot make this time, reply to this email.</p>`
    ),
  });
}

const button = (label, link) =>
  `<p style="margin:20px 0;"><a href="${escapeHtml(link)}" style="display:inline-block;background:#0304d2;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 28px;border-radius:10px;">${escapeHtml(label)}</a></p>`;

const small = (text) => `<p style="font-size:12px;color:#64748b;line-height:1.6;margin:0;">${escapeHtml(text)}</p>`;

/** Gives a panel member their own link to the interviews. */
export async function sendPanelLinkEmail({ to, name, title, canEvaluate, round, link }) {
  if (!brevoConfigured() || !to) return false;
  const does = canEvaluate
    ? 'You join the interview room once for all interviews. There you can ask questions, score each candidate and recommend a team and a position.'
    : 'You join the interview room once for all interviews, and can ask questions. You and the other Core Committee members who are not team heads fill in one scorecard together.';
  const privacy = 'This link signs you in as yourself, so please do not forward this email.';
  return sendSafe({
    to,
    subject: `Your interview panel link (${round})`,
    textContent: `Hi ${name},\n\nYou are on the IETE-ISF interview panel as ${title}. ${does}\n\nOpen the interviews: ${link}\n\n${privacy}`,
    htmlContent: emailShell(
      'You are on the interview panel',
      `<p style="font-size:14px;color:#334155;margin:0 0 12px;">Hi <strong>${escapeHtml(name)}</strong>, you are on the IETE-ISF interview panel as <strong>${escapeHtml(title)}</strong>. ${escapeHtml(does)}</p>${button('Open the interviews', link)}${small(privacy)}`
    ),
  });
}

/**
 * "Chat with a Student" emails: kind 'chatInvite' (to a listed student), 'chatNew' (a new question),
 * 'chatReply' (any later message) or 'chatDeclined' (the student chose "Not now"). The link signs the receiver in to their chats.
 */
export async function sendChatEmail(kind, { to, name, message, about, link }) {
  if (!brevoConfigured() || !to) return false;
  const { t } = await siteTexts();
  const words = { name };
  const subject = t(`shared.email.${kind}Subject`, words);
  const opening = t(`shared.email.${kind}Text`, words);
  const label = { chatInvite: 'Open my chats', chatNew: 'Read and reply', chatReply: 'Open the chat', chatDeclined: 'Open my chats' }[kind];
  const privacy = 'This button signs you in, so please do not forward this email. Replies to this email do not reach the chat.';
  const quote = message
    ? `<div style="background:#f3f5ff;border-left:3px solid #0304d2;border-radius:8px;padding:12px 14px;font-size:14px;color:#1e293b;line-height:1.6;white-space:pre-wrap;">${escapeHtml(message)}</div>`
    : '';
  return sendSafe({
    to,
    subject,
    textContent: `${opening}${message ? `\n\n"${message}"${about ? `\n${about}` : ''}` : ''}\n\n${label}: ${link}\n\n${privacy}`,
    htmlContent: emailShell(
      subject,
      `${typed(opening)}${quote}${about ? `<p style="font-size:12px;color:#64748b;margin:8px 0 0;">${escapeHtml(about)}</p>` : ''}${button(label, link)}${small(privacy)}`,
      t('shared.email.signature')
    ),
  });
}

/** Asks a participant how an event was. The link opens the form for them, without signing in. */
export async function sendFeedbackEmail({ to, name, event, link, teamLink }) {
  if (!brevoConfigured() || !to) return false;
  const { t } = await siteTexts();
  const words = { event, name };
  const opening = t('shared.email.feedbackText', words);
  const team = 'Were you in a team? Please send this link to your teammates, so that they can answer too:';
  const privacy = 'The button opens the form for you, so please do not forward this email.';
  return sendSafe({
    to,
    subject: t('shared.email.feedbackSubject', words),
    textContent: `Hi ${name},\n\n${opening}\n\nGive feedback: ${link}${teamLink ? `\n\n${team} ${teamLink}` : ''}\n\n${privacy}`,
    htmlContent: emailShell(
      t('shared.email.feedbackSubject', words),
      `<p style="font-size:14px;color:#334155;margin:0 0 12px;">Hi <strong>${escapeHtml(name)}</strong>,</p>${typed(opening)}${button('Give feedback', link)}${teamLink ? `<p style="font-size:13px;color:#475569;line-height:1.6;margin:0 0 12px;">${team}<br><a href="${escapeHtml(teamLink)}" style="color:#0304d2;font-weight:600;word-break:break-all;">${escapeHtml(teamLink)}</a></p>` : ''}${small(privacy)}`,
      t('shared.email.signature')
    ),
  });
}

/**
 * Tells a member about an online meeting of their group: a reminder, a new time (`was` is the one they were
 * told before) or that it is cancelled. The link opens the meeting for them. Throws when it was not sent.
 */
export async function sendMeetingEmail({ to, name, group, title, day, hours, about, was = '', cancelled, opensBefore, link, page }) {
  const [heading, opening] = cancelled
    ? ['This meeting is cancelled', `This ${group} meeting does not take place.`]
    : was
      ? ['This meeting has a new time', `The time of this ${group} meeting has changed. Please ignore the earlier time.`]
      : ['Your meeting is coming up', `This is a reminder for the online meeting of the ${group}.`];
  const rows = [
    ['Meeting', title],
    ['Earlier time', was],
    ['Date', day],
    [was ? 'New time (India time)' : 'Time (India time)', hours],
  ];
  const steps = [
    `Press Join Meeting. The meeting opens ${opensBefore} minutes before it starts.`,
    'Allow the camera and microphone when your browser asks. You do not need an app or another account.',
    `If the button does not work, sign in at ${page} with this email address and press Join Meeting there.`,
  ];
  const privacy = 'The button lets you in under your own name, so please do not forward this email.';
  const details = about
    ? `<div style="background:#f3f5ff;border-left:3px solid #0304d2;border-radius:8px;padding:12px 14px;margin:0 0 14px;font-size:14px;color:#1e293b;line-height:1.6;white-space:pre-wrap;">${escapeHtml(about)}</div>`
    : '';
  const join = `${button('Join Meeting', link)}<p style="font-size:14px;color:#334155;font-weight:700;margin:0 0 6px;">How to join</p><ol style="font-size:13px;color:#475569;line-height:1.6;margin:0 0 14px;padding-left:20px;">${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join('')}</ol>${small(privacy)}`;
  return sendBrevoEmail({
    to,
    subject: `${cancelled ? 'Cancelled' : was ? 'New time' : 'Reminder'}: ${title}, ${day}, ${hours}`,
    textContent: `Hi ${name},\n\n${opening}\n\n${rows.filter(([, v]) => v).map(([label, value]) => `${label}: ${value}`).join('\n')}${about ? `\n\n${about}` : ''}${cancelled ? '' : `\n\nJoin Meeting: ${link}\n\nHow to join:\n${steps.map((step, i) => `${i + 1}. ${step}`).join('\n')}\n\n${privacy}`}`,
    htmlContent: emailShell(
      heading,
      `<p style="font-size:14px;color:#334155;line-height:1.6;margin:0 0 12px;">Hi <strong>${escapeHtml(name)}</strong>, ${escapeHtml(opening.charAt(0).toLowerCase() + opening.slice(1))}</p>${detailRows(rows)}${details}${cancelled ? '' : join}`
    ),
  });
}

const EMAIL_PROBLEMS = {
  hardBounces: 'This address does not exist.',
  softBounces: 'The mailbox is full or did not answer.',
  bounces: 'The email came back.',
  blocked: 'Brevo blocks this address, because earlier emails came back.',
  invalid: 'This is not a working address.',
  error: 'Brevo could not send it.',
};

/**
 * What happened to emails sent since `since`: Map of message id → { state: 'delivered' | 'failed', note }.
 * Those still on their way are left out.
 */
export async function emailResults(ids, since) {
  const days = Math.min(30, Math.max(1, Math.ceil((Date.now() - new Date(since).getTime()) / 86400000) + 1));
  const res = await fetch(`https://api.brevo.com/v3/smtp/statistics/events?days=${days}&limit=2500`, {
    headers: { 'api-key': apiKey(), Accept: 'application/json' },
  });
  if (!res.ok) throw httpError(502, `Brevo did not say what happened to the emails (${res.status}).`);
  const { events } = await res.json();
  const results = new Map();
  for (const { messageId, event } of events || []) {
    if (!ids.includes(messageId)) continue;
    if (['delivered', 'opened', 'clicks', 'loadedByProxy', 'unsubscribed', 'spam'].includes(event)) results.set(messageId, { state: 'delivered', note: '' });
    else if (Object.hasOwn(EMAIL_PROBLEMS, event) && !results.has(messageId)) results.set(messageId, { state: 'failed', note: EMAIL_PROBLEMS[event] });
  }
  return results;
}

/** Tells the club that a chat was reported. The messages themselves stay in the admin panel. */
export async function sendChatReportEmail({ from, about, reason, paused, link }) {
  return sendSafe({
    to: notifyEmail(),
    subject: `Chat reported: ${reason}`,
    textContent: `${from} reported a chat with ${about}.\nReason: ${reason}${paused ? `\n${about} was paused automatically.` : ''}\n\nRead it: ${link}`,
    htmlContent: emailShell(
      'Chat reported',
      `${detailRows([['Reported by', from], ['About', about], ['Reason', reason], ['Paused automatically', paused ? 'Yes' : 'No']])}${button('Read the chat', link)}`
    ),
  });
}
