import nodemailer from 'nodemailer';
import type mongoose from 'mongoose';
import { NotificationLog } from '../models/index.ts';

function resolveSmtpConfig() {
  const user = process.env.SMTP_USER?.trim() || '';
  const rawPass = process.env.SMTP_PASS?.trim() || '';
  const rawHost = process.env.SMTP_HOST?.trim() || '';

  // Auto-select Gmail SMTP when a @gmail.com user is configured without an explicit host
  const host = rawHost || (user.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : '');
  const port = Number(process.env.SMTP_PORT || 587);
  const isGmail = host.toLowerCase() === 'smtp.gmail.com';
  const pass = isGmail ? rawPass.replace(/\s+/g, '') : rawPass;

  const defaultFrom = user.includes('@')
    ? `CertiShield <${user}>`
    : 'CertiShield <no-reply@certishield.org>';
  const from = process.env.SMTP_FROM?.trim() || defaultFrom;

  return { host, port, user, pass, from };
}

function getSmtpTransport() {
  const { host, port, user, pass } = resolveSmtpConfig();
  if (!host || !user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

export function isSmtpConfigured(): boolean {
  const { host, user, pass } = resolveSmtpConfig();
  return Boolean(host && user && pass);
}

export async function dispatchTransactionalEmail(params: {
  recipientEmail: string;
  organizationId?: mongoose.Types.ObjectId | string | null;
  template: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
  bodySummary: string;
}): Promise<{ status: 'Delivered' | 'Simulated (Dev)' | 'Failed' }> {
  const transporter = getSmtpTransport();
  const { from } = resolveSmtpConfig();

  let status: 'Delivered' | 'Simulated (Dev)' | 'Failed' = 'Simulated (Dev)';
  let errorDetail = '';

  if (transporter) {
    try {
      await transporter.sendMail({
        from,
        to: params.recipientEmail,
        subject: params.subject,
        text: params.textBody,
        html: params.htmlBody,
      });
      status = 'Delivered';
    } catch (err) {
      status = 'Failed';
      errorDetail = err instanceof Error ? err.message : 'SMTP delivery failed';
      console.error('[CertiShield SMTP Error]', errorDetail);
    }
  }

  await NotificationLog.create({
    recipientEmail: params.recipientEmail.toLowerCase(),
    organizationId: params.organizationId || null,
    template: params.template,
    subject: params.subject,
    bodySummary: params.bodySummary,
    status,
    errorDetail,
  });

  return { status };
}
