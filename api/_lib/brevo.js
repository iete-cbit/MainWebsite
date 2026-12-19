/**
 * Transactional email helper using Brevo REST API (zero extra dependencies).
 *
 * Env vars:
 *   BREVO_API_KEY         – from Brevo → SMTP & API → API Keys (starts with xkeysib-...)
 *   BREVO_SENDER_EMAIL    – verified sender email in Brevo (e.g. cbitietestudentforum@gmail.com)
 *   ADMIN_RECOVERY_EMAIL  – where admin reset OTPs & security alerts are sent
 *                           (defaults to BREVO_SENDER_EMAIL or cbitietestudentforum@gmail.com)
 */
import { httpError } from './http.js';

const apiKey = () => process.env.BREVO_API_KEY || '';
const senderEmail = () =>
  process.env.BREVO_SENDER_EMAIL || process.env.ADMIN_RECOVERY_EMAIL || 'cbitietestudentforum@gmail.com';
const senderName = () => process.env.BREVO_SENDER_NAME || 'CBIT IETE Student Forum';

export const recoveryEmail = () =>
  process.env.ADMIN_RECOVERY_EMAIL || process.env.BREVO_SENDER_EMAIL || 'cbitietestudentforum@gmail.com';

export function brevoConfigured() {
  return Boolean(apiKey() && senderEmail());
}

export async function sendBrevoEmail({ to, subject, htmlContent, textContent }) {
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
      subject,
      htmlContent,
      textContent,
    }),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw httpError(502, data?.message || `Brevo email error (${res.status}).`);
  }
  return true;
}

export async function sendResetOtpEmail({ code, expiresMinutes = 10 }) {
  const to = recoveryEmail();
  const subject = 'CBIT IETE Admin — Password Reset Code';
  const textContent = `Your CBIT IETE Admin password reset code is: ${code}\n\nThis code expires in ${expiresMinutes} minutes. If you did not request this, ignore this email.`;
  const htmlContent = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#05053a;">
      <h2 style="margin:0 0 12px;color:#0304d2;">CBIT IETE Admin Reset Code</h2>
      <p style="font-size:14px;color:#475569;line-height:1.6;margin:0 0 20px;">
        Use the 6-digit code below to reset your admin panel password. It expires in <strong>${expiresMinutes} minutes</strong>.
      </p>
      <div style="font-size:28px;font-weight:800;letter-spacing:0.3em;text-align:center;background:#f3f5ff;border:1px solid #c5ccff;border-radius:12px;padding:16px;color:#0304d2;margin-bottom:20px;">
        ${code}
      </div>
      <p style="font-size:12px;color:#64748b;margin:0;">
        If you did not request a password reset, you can safely ignore this email.
      </p>
    </div>
  `;
  return sendBrevoEmail({ to, subject, htmlContent, textContent });
}

export async function sendPasswordChangedAlert({ via }) {
  if (!brevoConfigured()) return false;
  const to = recoveryEmail();
  const when = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const subject = 'CBIT IETE Admin — Password Changed';
  const textContent = `Your CBIT IETE Admin password was changed (${via}) on ${when} IST. All previous sessions have been logged out.\n\nIf this wasn't you, use "Forgot password?" on /admin right away to reclaim access.`;
  const htmlContent = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#05053a;">
      <h2 style="margin:0 0 12px;color:#0304d2;">Admin Password Changed</h2>
      <p style="font-size:14px;color:#475569;line-height:1.6;margin:0 0 12px;">
        The CBIT IETE Admin password was changed via <strong>${via}</strong> on <strong>${when} IST</strong>.
        All other signed-in devices have been logged out.
      </p>
      <p style="font-size:13px;color:#dc2626;margin:0;">
        If this was not you, open <strong>/admin</strong> and click <strong>Forgot password?</strong> immediately to reset it.
      </p>
    </div>
  `;
  return sendBrevoEmail({ to, subject, htmlContent, textContent }).catch(() => false);
}
