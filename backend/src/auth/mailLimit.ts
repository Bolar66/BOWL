import { securityEvent } from '../security/events';

// Limits the messages that anyone can make the server send to an account: reset links and confirmation links. Without this
// somebody could fill a player's inbox, or use up the messages that the mail service sends in a day (300), and then the
// alerts would not arrive either. In memory, like the other limits.
export const MAIL_PAUSE_MS = 60 * 1000;
export const MAILS_PER_DAY = 5;
export const MAILS_PER_DAY_IN_ALL = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

type Kind = 'reset' | 'verify';

const sent = new Map<string, { count: number; lastAt: number; resetAt: number }>();
let all = { count: 0, resetAt: 0 };

// Call before anything else is done for the message. The message is counted at once, so requests that come at the same time
// cannot all pass.
export function allowAccountMail(kind: Kind, userId: number): boolean {
  const now = Date.now();
  if (all.resetAt <= now) all = { count: 0, resetAt: now + DAY_MS };
  const key = `${kind}:${userId}`;
  let entry = sent.get(key);
  if (!entry || entry.resetAt <= now) {
    if (sent.size > 10_000) {
      for (const [k, e] of sent) if (e.resetAt <= now) sent.delete(k);
    }
    entry = { count: 0, lastAt: 0, resetAt: now + DAY_MS };
  }
  if (now - entry.lastAt < MAIL_PAUSE_MS) return false;
  if (entry.count >= MAILS_PER_DAY || all.count >= MAILS_PER_DAY_IN_ALL) {
    // The pause starts again, so this is written to the log at most once a minute
    entry.lastAt = now;
    sent.set(key, entry);
    securityEvent('rate_limited', { userId, details: { limit: entry.count >= MAILS_PER_DAY ? 'account-mail' : 'all-mail' } });
    return false;
  }
  entry.count += 1;
  entry.lastAt = now;
  sent.set(key, entry);
  all.count += 1;
  return true;
}

// Tests start each case from nothing
export function clearMailLimits() {
  sent.clear();
  all = { count: 0, resetAt: 0 };
}
