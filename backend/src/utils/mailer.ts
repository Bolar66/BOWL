import nodemailer from 'nodemailer';
import { logger } from '../utils/logger';

// Sending e-mail over SMTP (e.g. Gmail with an app password). Settings from environment variables: SMTP_HOST,
// SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM. Without the settings (development) the message is printed to
// the server log instead of being sent.
const configured = !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const transporter = configured
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 465,
      secure: (Number(process.env.SMTP_PORT) || 465) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    })
  : null;

export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  if (!transporter) {
    // In development the message (e.g. a reset link) is shown in the log. In production the content is never
    // logged, because a reset link gives access to the account.
    if (process.env.NODE_ENV === 'production') {
      logger.error('the e-mail could not be sent: the SMTP settings are missing');
      return;
    }
    // JSON formatting: user input cannot add lines of its own to the log (log forging)
    logger.info({ mail: { to, subject, text } }, 'e-mail is not set up');
    return;
  }
  await transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    text,
  });
}
