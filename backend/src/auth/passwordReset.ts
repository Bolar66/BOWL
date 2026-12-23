import crypto from 'crypto';
import type { Request } from 'express';
import { pool } from '../db/pool';
import { securityEvent } from '../security/events';
import { logger } from '../utils/logger';
import { sendMail } from '../utils/mailer';
import { appLinkOrigin } from '../web/frontendOrigin';
import { hashToken } from './emailVerification';
import { refuseAccountMail } from './mailLimit';

const RESET_TTL_MS = 60 * 60 * 1000;

// Sends a reset link to the confirmed address of the account, if there is one
export async function sendResetLink(identifier: string, req: Request) {
  const result = await pool.query(
    'SELECT id, username, email FROM users WHERE email IS NOT NULL AND (LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($1))',
    [identifier]
  );
  const user = result.rows[0];
  if (!user || refuseAccountMail({ kind: 'reset', userId: user.id, to: user.email, req })) return;
  securityEvent('password_reset_requested', { req, userId: user.id, username: user.username });
  const origin = appLinkOrigin();
  if (!origin) {
    logger.error('reset link not sent: APP_URL or FRONTEND_URL is missing');
    return;
  }
  // The links sent before still work: messages can arrive in any order, and otherwise anyone could cancel the link of
  // somebody else by asking for a new one. Using one of them ends them all.
  const token = crypto.randomBytes(32).toString('hex');
  await pool.query(
    'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [user.id, hashToken(token), new Date(Date.now() + RESET_TTL_MS)]
  );
  await sendMail(
    user.email,
    'BOWL: reset your password',
    `Hi ${user.username}!\n\nYou can set a new password with this link (valid for one hour):\n${origin}/reset-password?token=${token}\n\nIf you did not ask for this, you can ignore this message.`
  );
}

// When the password or the address of the account changes in another way
export async function cancelResetLinks(userId: number): Promise<void> {
  await pool.query('DELETE FROM password_resets WHERE user_id = $1', [userId]);
}

// A link that does not work any more is of no use to anyone
export async function purgeExpiredResets(): Promise<void> {
  await pool.query('DELETE FROM password_resets WHERE expires_at < now()');
}
