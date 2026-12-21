import { createHmac, hkdfSync } from 'crypto';
import type { Request } from 'express';
import { pool } from '../db/pool';
import { clientIp } from '../web/clientIp';
import { TokenBucket } from '../realtime/tokenBucket';
import { logger } from '../utils/logger';

// Tietoturvatapahtumat: jokainen tapahtuma kirjoitetaan lokiin (JSON-rivi, kenttä security: true)
// ja security_events-tauluun, jossa se säilyy 90 päivää (Renderin ilmainen loki katoaa nopeasti).
//
// IP-osoitteesta tallennetaan vain HMAC-tiiviste. Samasta osoitteesta tulevat yritykset voi yhdistää
// toisiinsa, mutta itse osoitetta ei voi lukea eikä arvata ilman palvelimen avainta. Avain johdetaan
// JWT_SECRETistä (HKDF), joten erillistä salaisuutta ei tarvita.
//
// Salasanoja, tunnisteita tai sähköpostiosoitteita ei koskaan kirjata.

export type SecurityEventName =
  | 'login_failed'              // väärä tunnus tai salasana
  | 'login_locked'              // tunnus lukittui liian monen väärän salasanan jälkeen
  | 'account_created'
  | 'password_check_failed'     // väärä nykyinen salasana arkaluonteisessa toiminnossa (varastettu tunniste?)
  | 'password_changed'
  | 'password_set'              // vieras lisäsi salasanan
  | 'password_reset_requested'
  | 'password_reset_completed'
  | 'email_change_requested'
  | 'email_verified'
  | 'email_removed'
  | 'account_deleted'
  | 'rate_limited';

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

// Hyökkäyksen aikana tapahtumia voi tulla paljon: tietokantaan kirjoitetaan enintään ~2 sekunnissa
// (purske 120), loput vain lokiin. Näin loki ei voi täyttää tietokantaa.
const dbBudget = new TokenBucket(120, 2);

export function securityEvent(event: SecurityEventName, { req, userId = null, username = null, details }: EventContext = {}) {
  const ipHash = req ? hashIp(clientIp(req)) : null;
  const level = WARN_EVENTS.has(event) ? 'warn' : 'info';
  const stored = dbBudget.take();
  logger[level]({ security: true, event, userId, username, ipHash, ...details, ...(stored ? {} : { notStored: true }) }, 'tietoturvatapahtuma');
  if (!stored) return;
  pool.query(
    'INSERT INTO security_events (event, user_id, username, ip_hash, details) VALUES ($1, $2, $3, $4, $5)',
    [event, userId, username?.slice(0, 50) ?? null, ipHash, details ? JSON.stringify(details) : null]
  ).catch(err => logger.error({ err, event }, 'Tietoturvatapahtuman tallennus epäonnistui'));
}

export async function purgeOldSecurityEvents(): Promise<void> {
  await pool.query(`DELETE FROM security_events WHERE created_at < now() - make_interval(days => $1)`, [RETENTION_DAYS]);
}
