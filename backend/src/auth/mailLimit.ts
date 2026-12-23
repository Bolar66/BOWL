import type { Request } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { securityEvent } from '../security/events';
import { clientIp } from '../web/clientIp';

// Limits the messages that anyone can make the server send: reset links and confirmation links. Without this somebody could
// fill an inbox, or use up the messages that the mail service sends in a day (300), and then the alerts would not arrive
// either. The limit of an account is not enough alone, because anybody can make more accounts. In memory, like the other
// limits.
export const MAIL_PAUSE_MS = 60 * 1000;
// To one account, and to one address from all accounts together
export const MAILS_PER_DAY = 5;
// Enough for a group of friends who sign up in the same home
export const MAILS_PER_DAY_FROM_ONE_PLACE = 20;
export const MAILS_PER_DAY_IN_ALL = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

// userId is null when the account does not exist yet
interface AccountMail { kind: 'reset' | 'verify'; userId: number | null; to: string; req: Request }
// wait = this address was sent a message less than a minute ago, full = a limit of the day
export type MailRefusal = 'wait' | 'full';
interface Counter { count: number; lastAt: number; resetAt: number }

const counters = new Map<string, Counter>();

function counterOf(key: string, now: number): Counter {
  const counter = counters.get(key);
  return counter && counter.resetAt > now ? counter : { count: 0, lastAt: 0, resetAt: now + DAY_MS };
}

// Call before anything else is done for the message. Null = the message may go. It is counted at once, so requests that come at
// the same time cannot all pass.
export function refuseAccountMail({ kind, userId, to, req }: AccountMail): MailRefusal | null {
  const now = Date.now();
  const limits = [
    { name: 'address-mail', key: `${kind}:address:${to.toLowerCase()}`, max: MAILS_PER_DAY },
    ...(userId === null ? [] : [{ name: 'account-mail', key: `${kind}:account:${userId}`, max: MAILS_PER_DAY }]),
    { name: 'place-mail', key: `place:${ipKeyGenerator(clientIp(req))}`, max: MAILS_PER_DAY_FROM_ONE_PLACE },
    { name: 'all-mail', key: 'all', max: MAILS_PER_DAY_IN_ALL },
  ].map(limit => ({ ...limit, counter: counterOf(limit.key, now) }));

  // The pause is for the address and not for the account, so that a mistyped address can be corrected at once
  const address = limits[0]!;
  if (now - address.counter.lastAt < MAIL_PAUSE_MS) return 'wait';
  const full = limits.find(({ counter, max }) => counter.count >= max);
  if (full) {
    // The pause starts again, so this is written to the log at most once a minute
    counters.set(address.key, { ...address.counter, lastAt: now });
    securityEvent('rate_limited', { req, userId, details: { limit: full.name } });
    return 'full';
  }
  if (counters.size > 10_000) {
    for (const [key, counter] of counters) if (counter.resetAt <= now) counters.delete(key);
  }
  for (const { key, counter } of limits) counters.set(key, { ...counter, count: counter.count + 1, lastAt: now });
  return null;
}

// Tests start each case from nothing
export function clearMailLimits() {
  counters.clear();
}
