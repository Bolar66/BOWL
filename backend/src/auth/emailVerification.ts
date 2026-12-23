import crypto from 'crypto';
import type { Request } from 'express';
import { pool } from '../db/pool';
import { sendMail } from '../utils/mailer';
import { isUniqueViolation } from '../utils/errors';
import { appLinkOrigin } from '../web/frontendOrigin';
import { logger } from '../utils/logger';
import { refuseAccountMail } from './mailLimit';

// E-mail verification. An address is taken into use (users.email) only when the user opens the link.
//
// Sign-up and the profile do not reveal whether an address already belongs to another account: the answer and
// the "waiting for verification" state always look the same. If the address is taken, its owner gets a notice
// and nobody gets a verification link. The owner learns about it, but others cannot find out who has an
// account.

export const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;

export const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

const send = (to: string, subject: string, text: string) => {
  sendMail(to, subject, text).catch(err => logger.error({ err }, 'sending the verification e-mail failed'));
};

// Asked before a link is promised. Null = it can be sent, otherwise the reason that the player is told.
export function refuseVerification(userId: number | null, email: string, req: Request): string | null {
  const refusal = refuseAccountMail({ kind: 'verify', userId, to: email, req });
  if (refusal === 'wait') return 'We sent a message to this address a moment ago. Wait a minute before you ask for another one.';
  return refusal && 'Too many messages today. Try again tomorrow.';
}

// Creates a pending verification and sends the message in the background. When the function returns, the
// profile already shows "waiting for verification"; how long the sending takes, or whether it fails, does not
// show in the response.
export async function requestEmailVerification(userId: number, username: string, email: string): Promise<void> {
  const origin = appLinkOrigin();
  if (!origin) {
    logger.error('verification link not sent: APP_URL or FRONTEND_URL is missing');
    return;
  }
  const taken = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1 AND id <> $2', [email, userId]);
  // A pending row is always created, so the profile shows the same state. The token for a taken address is
  // not sent to anyone, so it can never be verified.
  const token = crypto.randomBytes(32).toString('hex');
  // The links sent before to the same address still work, because messages can arrive in any order. Links to another address,
  // such as a mistyped one, do not.
  await pool.query('DELETE FROM email_verifications WHERE user_id = $1 AND email <> $2', [userId, email]);
  await pool.query(
    'INSERT INTO email_verifications (user_id, email, token_hash, expires_at) VALUES ($1, $2, $3, $4)',
    [userId, email, hashToken(token), new Date(Date.now() + VERIFY_TTL_MS)]
  );

  if (taken.rows.length > 0) {
    send(
      email,
      'BOWL: someone tried to add your email address',
      `Hi!\n\nSomeone tried to add this address to the BOWL account ${username}. The address already belongs to your account, and it was not moved.\n\nIf you have forgotten your password, you can ask for a reset link on the login page. Otherwise you can ignore this message.`
    );
    return;
  }
  send(
    email,
    'BOWL: confirm your email address',
    `Hi ${username}!\n\nConfirm your email address with this link (valid for 24 hours):\n${origin}/verify-email?token=${token}\n\nThe address can be used for resetting your password only after you have opened the link. If you did not add the address, you can ignore this message.`
  );
}

// Cancels a pending verification (e.g. when the user removes the e-mail address from the profile)
export async function cancelEmailVerification(userId: number): Promise<void> {
  await pool.query('DELETE FROM email_verifications WHERE user_id = $1', [userId]);
}

export type VerifyResult = { ok: true; email: string; userId: number } | { ok: false; reason: 'invalid' | 'taken' };

// The token is deleted by the same query that checks it: a link works only once
export async function confirmEmail(token: string): Promise<VerifyResult> {
  if (!/^[a-f0-9]{64}$/.test(token)) return { ok: false, reason: 'invalid' };
  const result = await pool.query(
    'DELETE FROM email_verifications WHERE token_hash = $1 AND expires_at > now() RETURNING user_id, email',
    [hashToken(token)]
  );
  const row = result.rows[0] as { user_id: number; email: string } | undefined;
  if (!row) return { ok: false, reason: 'invalid' };
  try {
    await pool.query('UPDATE users SET email = $1 WHERE id = $2', [row.email, row.user_id]);
  } catch (err) {
    // Someone else verified the same address first (unique constraint in the database)
    if (isUniqueViolation(err)) return { ok: false, reason: 'taken' };
    throw err;
  }
  await cancelEmailVerification(row.user_id);
  return { ok: true, email: row.email, userId: row.user_id };
}

// Expired addresses that were never verified are deleted (privacy: nothing is kept without a reason)
export async function purgeExpiredVerifications(): Promise<void> {
  await pool.query('DELETE FROM email_verifications WHERE expires_at < now()');
}
