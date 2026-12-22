import { pool } from '../db/pool';
import type { SecurityEventName } from '../security/events';
import { logger } from '../utils/logger';
import { mailAvailable, sendMail } from '../utils/mailer';

// Tells the maintainer by e-mail when something unusual happens, because nobody reads the log all the time.
//
// Every kind of trouble has a limit that normal play does not reach. When a limit is reached within 15 minutes, one message
// is sent, and the next one about the same subject after 6 hours at the earliest: an attack must not become a flood of
// e-mail. The message has only numbers, no usernames or addresses.

export type Trouble = SecurityEventName | 'server_error' | 'browser_error';
type Subject = 'security' | 'errors' | 'crash';

const WINDOW_MS = 15 * 60 * 1000;
const QUIET_HOURS = 6;

const LIMITS: Partial<Record<Trouble, { limit: number; subject: Subject; text: string }>> = {
  login_failed: { limit: 30, subject: 'security', text: 'failed logins' },
  login_locked: { limit: 3, subject: 'security', text: 'accounts locked after wrong passwords' },
  password_check_failed: { limit: 10, subject: 'security', text: 'wrong passwords from someone who is already logged in' },
  account_created: { limit: 40, subject: 'security', text: 'new accounts' },
  rate_limited: { limit: 10, subject: 'security', text: 'times that a limit stopped someone' },
  server_error: { limit: 5, subject: 'errors', text: 'errors on the server' },
  browser_error: { limit: 5, subject: 'errors', text: 'new kinds of errors in browsers' },
};

const TITLES: Record<Subject, string> = { security: 'BOWL: unusual activity', errors: 'BOWL: errors in the app', crash: 'BOWL: the server crashed' };

// In memory, like the other limits: how many times in the present 15 minutes
let counts = new Map<Trouble, number>();
let countsEnd = 0;

export function countTrouble(kind: Trouble): void {
  const rule = LIMITS[kind];
  if (!rule) return;
  const now = Date.now();
  if (now >= countsEnd) { counts = new Map(); countsEnd = now + WINDOW_MS; }
  const count = (counts.get(kind) ?? 0) + 1;
  counts.set(kind, count);
  // Exactly at the limit, so once in 15 minutes for each kind
  if (count === rule.limit) alert(rule.subject, countsOf(rule.subject)).catch(err => logger.warn({ err }, 'sending the alert failed'));
}

function countsOf(subject: Subject): string {
  const lines = [...counts].flatMap(([kind, count]) => (LIMITS[kind]?.subject === subject ? [`- ${count} ${LIMITS[kind].text}`] : []));
  return ['Within 15 minutes at the most:', ...lines].join('\n');
}

// One time is enough for a crash
export function alertCrash(): Promise<void> {
  return alert('crash', 'An unexpected error stopped the server, and it is starting again. The error is in the log ("level":"fatal").');
}

async function alert(subject: Subject, what: string): Promise<void> {
  const text = [
    what, '',
    'What to do: see "When an alert arrives" in SECURITY.md.',
    `The next message about this subject comes after ${QUIET_HOURS} hours at the earliest.`,
  ].join('\n');
  // The log has it in any case
  logger.warn({ alert: subject, text }, 'alert');
  const to = process.env.ALERT_EMAIL || process.env.FEEDBACK_EMAIL;
  if (!to || !mailAvailable()) return;

  // The time of the last message is in the database, so that a restart does not start the count again
  const reserved = await pool.query<{ id: number }>(
    `INSERT INTO security_events (event, details)
     SELECT 'alert_sent', jsonb_build_object('subject', $1::text)
      WHERE NOT EXISTS (SELECT 1 FROM security_events
             WHERE event = 'alert_sent' AND details->>'subject' = $1::text AND created_at > now() - make_interval(hours => $2))
     RETURNING id`,
    [subject, QUIET_HOURS]
  );
  const row = reserved.rows[0];
  if (!row) return;
  try {
    await sendMail(to, TITLES[subject], text);
  } catch (err) {
    // Not sent: the next time is not postponed
    await pool.query('DELETE FROM security_events WHERE id = $1', [row.id]);
    throw err;
  }
}

// Tests start each case from nothing
export function clearTrouble() {
  countsEnd = 0;
}
