import { Resend } from 'resend';
import { env } from '../config/env.js';

// Email is optional. Providers, in order of preference:
//   1. Brevo (BREVO_API_KEY): free 300 emails/day to anyone; only the sender
//      address must be verified in Brevo (no domain needed). Sent over HTTPS,
//      so it also works on hosts that block SMTP (like Render's free tier).
//   2. Resend (RESEND_API_KEY): without a verified domain it can only send to
//      your own Resend account email.
// With neither, every email is printed to the server log instead of being
// sent, so the rest of the app keeps working.
const resend = !env.BREVO_API_KEY && env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;
const provider: 'brevo' | 'resend' | null = env.BREVO_API_KEY ? 'brevo' : resend ? 'resend' : null;

// resend.dev is the only sender Resend accepts without a verified domain.
const FROM = env.EMAIL_FROM ?? 'Spotbot <onboarding@resend.dev>';

interface EmailMessage {
  to: string;
  subject: string;
  html: string;
}

function logEmail(message: EmailMessage, reason: string) {
  const links = [...message.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  console.log(
    `\n📧 [EMAIL ${reason}] To: ${message.to}\n   Subject: ${message.subject}` +
      (links.length ? `\n   Links: ${links.join(', ')}` : '') +
      '\n',
  );
}

/** "Name <email>" or "email" → Brevo sender object */
export function parseSender(from: string): { name?: string; email: string } {
  const match = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  if (match) return { name: match[1] || undefined, email: match[2] };
  return { email: from.trim() };
}

async function sendWithBrevo(message: EmailMessage): Promise<void> {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': env.BREVO_API_KEY!,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      sender: parseSender(FROM),
      to: [{ email: message.to }],
      subject: message.subject,
      htmlContent: message.html,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Brevo ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
}

// Sends an email. Never throws: a failed email must not break the request
// that triggered it (signup, invite, password reset, ...).
async function sendEmail(message: EmailMessage): Promise<boolean> {
  const isDev = env.NODE_ENV === 'development' || env.NODE_ENV === 'test';

  if (!provider) {
    logEmail(message, 'NOT SENT — no email provider configured');
    return false;
  }

  if (isDev) logEmail(message, 'DEV COPY');

  try {
    if (provider === 'brevo') {
      await sendWithBrevo(message);
      return true;
    }
    const { error } = await resend!.emails.send({ from: FROM, ...message });
    if (error) {
      console.error(`Failed to send email "${message.subject}" to ${message.to}:`, error);
      return false;
    }
    return true;
  } catch (err) {
    console.error(`Failed to send email "${message.subject}" to ${message.to}:`, err);
    return false;
  }
}

export async function sendPasswordResetEmail(to: string, resetLink: string) {
  // Always appears successful to the caller to prevent email enumeration.
  await sendEmail({
    to,
    subject: 'Reset your password',
    html: `<p>Click here to reset your password: <a href="${resetLink}">Reset Password</a></p>`,
  });
}

export async function sendPaymentFailedEmail(
  email: string,
  name: string,
  data: { planName: string; invoiceUrl: string }
) {
  await sendEmail({
    to: email,
    subject: 'Action required: Payment failed for your Spotbot subscription',
    html: `
      <h2>Hi ${name},</h2>
      <p>We were unable to process your payment for your Spotbot ${data.planName} subscription.</p>
      <p>To keep your account active, please update your payment method:</p>
      <a href="${data.invoiceUrl}" style="
        display: inline-block;
        background: #6366f1;
        color: white;
        padding: 12px 24px;
        border-radius: 8px;
        text-decoration: none;
        font-weight: 600;
        margin: 16px 0;
      ">Update Payment Method</a>
      <p>If you have any questions, just reply to this email.</p>
      <p>— The Spotbot Team</p>
    `,
  });
}

export async function sendInvitationEmail(
  toEmail: string,
  inviterName: string,
  orgName: string,
  inviteUrl: string,
  role: string,
) {
  await sendEmail({
    to: toEmail,
    subject: `${inviterName} invited you to join ${orgName} on Spotbot`,
    html: `
      <div style="font-family: sans-serif; max-width: 500px; margin: 0 auto;">
        <h2 style="color: #6366f1;">You're invited to Spotbot</h2>
        <p>
          <strong>${inviterName}</strong> has invited you to join
          <strong>${orgName}</strong> as a ${role} on Spotbot —
          the influencer fraud detection platform for agencies.
        </p>
        <p>Click the button below to accept your invitation and
          create your account:</p>
        <a href="${inviteUrl}"
          style="
            display: inline-block;
            background: #6366f1;
            color: white;
            padding: 12px 24px;
            border-radius: 8px;
            text-decoration: none;
            font-weight: 600;
            margin: 16px 0;
          ">
          Accept Invitation →
        </a>
        <p style="color: #6b7280; font-size: 14px;">
          This invitation expires in 48 hours.
          If you did not expect this invitation, you can safely ignore it.
        </p>
        <p style="color: #6b7280; font-size: 12px;">
          Or copy this link: ${inviteUrl}
        </p>
      </div>
    `,
  });
}

export async function sendSalesLeadNotification(lead: {
  id: string
  companyName: string
  contactName: string
  contactEmail: string
  teamSize: string | null
  estimatedScansPerMonth: string | null
  message: string | null
}) {
  if (!env.ADMIN_EMAIL) {
    console.log(`\n📧 New sales lead ${lead.id} from ${lead.companyName} (set ADMIN_EMAIL to get these by email)\n`);
    return;
  }

  await sendEmail({
    to: env.ADMIN_EMAIL,
    subject: `New Enterprise Lead: ${lead.companyName}`,
    html: `
      <h2>New Enterprise Sales Lead</h2>
      <table style="border-collapse: collapse; width: 100%;">
        <tr><td style="padding:8px; font-weight:bold;">Company</td>
          <td style="padding:8px;">${lead.companyName}</td></tr>
        <tr><td style="padding:8px; font-weight:bold;">Contact</td>
          <td style="padding:8px;">${lead.contactName}</td></tr>
        <tr><td style="padding:8px; font-weight:bold;">Email</td>
          <td style="padding:8px;">${lead.contactEmail}</td></tr>
        <tr><td style="padding:8px; font-weight:bold;">Team Size</td>
          <td style="padding:8px;">${lead.teamSize ?? 'Not specified'}</td></tr>
        <tr><td style="padding:8px; font-weight:bold;">Est. Scans/Month</td>
          <td style="padding:8px;">${lead.estimatedScansPerMonth ?? 'Not specified'}</td></tr>
        <tr><td style="padding:8px; font-weight:bold;">Message</td>
          <td style="padding:8px;">${lead.message ?? '—'}</td></tr>
      </table>
      <p>Lead ID: ${lead.id}</p>
    `,
  });
}

export async function sendSalesLeadConfirmation(
  email: string,
  contactName: string,
) {
  await sendEmail({
    to: email,
    subject: 'We received your Spotbot Enterprise inquiry',
    html: `
      <h2>Hi ${contactName},</h2>
      <p>Thanks for your interest in Spotbot Enterprise!</p>
      <p>Our team has received your request and will reach out
        within 1 business day to discuss your needs and set up
        a custom plan.</p>
      <p>In the meantime, feel free to explore Spotbot's existing
        features on your current plan.</p>
      <p>— The Spotbot Team</p>
    `,
  });
}
