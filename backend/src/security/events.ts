import { createHmac, hkdfSync } from 'crypto';
import type { Request } from 'express';
import { pool } from '../db/pool';
import { clientIp } from '../web/clientIp';
import { TokenBucket } from '../realtime/tokenBucket';
import { countTrouble } from '../monitoring/alerts';
import { logger } from '../utils/logger';

// Security events: every event is written to the log (a JSON line with the field security: true) and to the
// security_events table, where it is kept for 90 days (Render's free log disappears quickly).
//
// Only an HMAC of the IP address is stored. Attempts from the same address can be linked to each other, but
// the address itself cannot be read or guessed without the server's key. The key is derived from JWT_SECRET
// (HKDF), so no separate secret is needed.
//
// Passwords, tokens and e-mail addresses are never logged.

export type SecurityEventName =
  | 'login_failed'              // wrong username or password
  | 'login_locked'              // the account was locked after too many wrong passwords
  | 'account_created'
  | 'password_check_failed'     // wrong current password in a sensitive action (a stolen token?)
  | 'password_changed'
  | 'password_set'              // a guest added a password
  | 'password_reset_requested'
  | 'password_reset_completed'
  | 'email_change_requested'
  | 'email_verified'
  | 'email_removed'
  | 'account_deleted'
  | 'rate_limited'
  | 'alert_sent';             // the maintainer was told by e-mail (monitoring/alerts.ts)

const WARN_EVENTS = new Set<SecurityEventName>(['login_failed', 'login_locked', 'password_check_failed', 'rate_limited']);
export const RETENTION_DAYS = 90;

interface EventContext {
  req?: Request;
  userId?: number | null;
  username?: string | null;
  details?: Record<string, string | number | boolean | null>;
}

let ipKey: Buffer | null = null;
function hashIp(ip: string): string | null {
  const secret = process.env.JWT_SECRET;
  if (!secret || !ip || ip === 'unknown') return null;
  ipKey ??= Buffer.from(hkdfSync('sha256', secret, '', 'bowl-security-event-ip', 32));
  return createHmac('sha256', ipKey).update(ip).digest('hex');
}

// An attack can cause many events: at most about 2 a second are written to the database (a burst of 120), the
// rest only to the log. That way the log cannot fill up the database.
const dbBudget = new TokenBucket(120, 2);

export function securityEvent(event: SecurityEventName, { req, userId = null, username = null, details }: EventContext = {}) {
  const ipHash = req ? hashIp(clientIp(req)) : null;
  countTrouble(event);
  const level = WARN_EVENTS.has(event) ? 'warn' : 'info';
  const stored = dbBudget.take();
  logger[level]({ security: true, event, userId, username, ipHash, ...details, ...(stored ? {} : { notStored: true }) }, 'security event');
  if (!stored) return;
  pool.query(
    'INSERT INTO security_events (event, user_id, username, ip_hash, details) VALUES ($1, $2, $3, $4, $5)',
    [event, userId, username?.slice(0, 50) ?? null, ipHash, details ? JSON.stringify(details) : null]
  ).catch(err => logger.error({ err, event }, 'saving the security event failed'));
}

export async function purgeOldSecurityEvents(): Promise<void> {
  await pool.query(`DELETE FROM security_events WHERE created_at < now() - make_interval(days => $1)`, [RETENTION_DAYS]);
}
