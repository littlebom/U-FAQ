import nodemailer from "nodemailer";

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Retrying does not help: the deployment has no SMTP host or no sender address. */
export class SmtpNotConfiguredError extends Error {
  constructor() {
    super("SMTP is not configured: set SMTP_HOST and MAIL_FROM");
    this.name = "SmtpNotConfiguredError";
  }
}

/** Sends one message. Throws on any failure, so a caller that counts sent mail never counts one that did not leave. */
export async function sendMail(message: MailMessage): Promise<void> {
  const host = process.env.SMTP_HOST;
  const from = process.env.MAIL_FROM;
  if (!host || !from) throw new SmtpNotConfiguredError();

  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    ...(user && pass ? { auth: { user, pass } } : {}),
  });
  await transporter.sendMail({ from, ...message });
}
