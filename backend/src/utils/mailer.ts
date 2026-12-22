import nodemailer from 'nodemailer';
import { logger } from '../utils/logger';

// Sending e-mail. There are two ways, chosen by the environment variables:
//
// BREVO_API_KEY and MAIL_FROM: over HTTPS, with the API of the e-mail service Brevo. This is the one for production,
//   because Render blocks the SMTP ports 25, 465 and 587 on its free servers.
// SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM: any SMTP server.
//
// Without either of them the message is printed to the log in development. In production the app says that it cannot send
// e-mail, instead of promising a message that never comes (mailAvailable).

const TIMEOUT_MS = 15_000;
const production = process.env.NODE_ENV === 'production';

interface Transport {
  // Fails if messages cannot be sent with these settings
  check: () => Promise<unknown>;
  send: (to: string, subject: string, text: string) => Promise<unknown>;
}

function brevo(key: string, from: string): Transport {
  async function call(path: string, init: RequestInit = {}) {
    const res = await fetch(`https://api.brevo.com/v3${path}`, {
      ...init,
      headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return;
    // The text of the answer may repeat the address of the receiver, so only its code goes to the log
    const { code } = (await res.json().catch(() => ({}))) as { code?: unknown };
    throw new Error(`Brevo answered ${res.status}${typeof code === 'string' && /^[a-z_]{1,40}$/.test(code) ? ` ${code}` : ''}`);
  }
  // "BOWL <address>" → address
  const email = /<([^>]+)>/.exec(from)?.[1] ?? from;
  return {
    check: () => call('/account'),
    send: (to, subject, text) => call('/smtp/email', {
      method: 'POST',
      body: JSON.stringify({ sender: { name: 'BOWL', email }, to: [{ email: to }], subject, textContent: text }),
    }),
  };
}

function smtp(host: string, user: string, pass: string): Transport {
  const port = Number(process.env.SMTP_PORT) || 465;
  const secure = port === 465;
  const transporter = nodemailer.createTransport({
    // Other ports start without encryption. requireTLS: the password is never sent before the connection is encrypted.
    host, port, secure, requireTLS: !secure, auth: { user, pass },
    connectionTimeout: TIMEOUT_MS, greetingTimeout: TIMEOUT_MS,
  });
  return {
    check: () => transporter.verify(),
    send: (to, subject, text) => transporter.sendMail({ from: process.env.MAIL_FROM || user, to, subject, text }),
  };
}

function chooseTransport(): Transport | null {
  const { BREVO_API_KEY, MAIL_FROM, SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
  if (BREVO_API_KEY && MAIL_FROM) return brevo(BREVO_API_KEY, MAIL_FROM);
  if (SMTP_HOST && SMTP_USER && SMTP_PASS) return smtp(SMTP_HOST, SMTP_USER, SMTP_PASS);
  return null;
}

const transport = chooseTransport();
let broken = false;

// Tried at the start and then every hour for as long as it does not work. The result is seen in the log.
export async function checkMail(): Promise<void> {
  if (!transport) {
    if (production) logger.warn('e-mail is off: set BREVO_API_KEY and MAIL_FROM');
    return;
  }
  try {
    await transport.check();
    broken = false;
    logger.info('e-mail is ready');
  } catch (err) {
    broken = true;
    logger.warn({ err }, 'e-mail does not work with the present settings');
  }
}

// Can a message be promised to the player?
export function mailAvailable(): boolean {
  return transport ? !broken : !production;
}

export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  if (transport) {
    await transport.send(to, subject, text);
    return;
  }
  // In development the message (e.g. a reset link) is shown in the log. In production the content is never logged, because a
  // reset link gives access to the account.
  if (production) {
    logger.error('the e-mail could not be sent: the settings are missing');
    return;
  }
  // JSON formatting: user input cannot add lines of its own to the log (log forging)
  logger.info({ mail: { to, subject, text } }, 'e-mail is not set up');
}
