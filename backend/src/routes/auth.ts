import { Router } from 'express';
import { pool } from '../db/pool';
import { rateLimit } from '../middleware/rateLimit';
import { validateEmail, validatePassword, validateUsername } from '../utils/validation';
import { mailAvailable } from '../utils/mailer';
import { cancelEmailVerification, confirmEmail, hashToken, refuseVerification, requestEmailVerification } from '../auth/emailVerification';
import { cancelResetLinks, sendResetLink } from '../auth/passwordReset';
import { endSession, renewSession, revokeTokens, startSession } from '../auth/tokens';
import { GUEST_PASSWORD_MARKER, hashPassword, needsRehash, verifyPassword } from '../auth/passwords';
import { clearLoginFailures, loginLockedFor, recordLoginFailure } from '../middleware/loginGuard';
import { isUniqueViolation } from '../utils/errors';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { logger } from '../utils/logger';
import { securityEvent } from '../security/events';
import { countUsage } from '../usage/counters';

const router = Router();

// Renews a token. Needs a valid (not revoked) token, so a token that has expired or whose login has ended cannot be
// renewed. This and logging out are placed before the general rate limit: both need a valid token, so there is nothing to
// guess at.
router.post('/refresh', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const result = await pool.query('SELECT id, username, token_version, password_hash FROM users WHERE id = $1', [req.userId]);
    const user = result.rows[0];
    const token = user && await renewSession({ ...user, isGuest: user.password_hash === GUEST_PASSWORD_MARKER }, req.sessionId ?? null);
    if (!token) return res.status(401).json({ error: 'Your login has expired. Please log in again.' });
    res.json({ token, username: user.username });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// Logging out ends the login on the server too, so a copy of the token stops working
router.post('/logout', authenticateToken, async (req: AuthRequest, res) => {
  try {
    if (req.sessionId) await endSession(req.userId!, req.sessionId);
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// Stops password guessing and mass account creation
router.use(rateLimit({ name: 'auth', windowMs: 15 * 60 * 1000, max: 30, message: 'Too many attempts. Wait a moment and try again.' }));

// Sign-up
router.post('/register', async (req, res) => {
  const checked = validateUsername(req.body?.username, 3);
  if (!checked.ok) return res.status(400).json({ error: checked.error });
  const { username } = checked;
  const password = req.body?.password;
  const passwordError = validatePassword(password, username);
  if (passwordError) return res.status(400).json({ error: passwordError });
  const emailCheck = validateEmail(req.body?.email);
  if (!emailCheck.ok) return res.status(400).json({ error: emailCheck.error });
  const { email } = emailCheck;
  if (email && !mailAvailable()) {
    return res.status(503).json({ error: 'The server can’t send email right now. Leave the email empty: you can add it later in your profile.' });
  }

  try {
    const existing = await pool.query('SELECT id FROM users WHERE LOWER(username) = LOWER($1)', [username]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'That username is already taken' });
    }
    if (email && refuseVerification(null, email, req)) {
      return res.status(429).json({ error: 'We can’t send a message to this address right now. Leave the email empty: you can add it later in your profile.' });
    }

    const passwordHash = await hashPassword(password);
    // The e-mail address is not stored directly: it waits for verification (see auth/emailVerification.ts).
    // The answer is the same whether or not the address is already in use.
    const result = await pool.query(
      'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username, token_version',
      [username, passwordHash]
    );

    const user = result.rows[0];
    const token = await startSession({ ...user, isGuest: false });

    securityEvent('account_created', { req, userId: user.id, username: user.username, details: { guest: false } });
    countUsage('account_registered');
    if (email) await requestEmailVerification(user.id, user.username, email);
    res.status(201).json({ token, user: { id: user.id, username: user.username }, emailPending: !!email });
  } catch (err) {
    // A request at the same time took the same name (unique constraint in the database)
    if (isUniqueViolation(err)) return res.status(409).json({ error: 'That name is already taken' });
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// Playing as a guest: only a username, no password. The account gets a marker in place of the password
// (GUEST_PASSWORD_MARKER), so it cannot be used to log in with a password.

router.post('/guest', async (req, res) => {
  const checked = validateUsername(req.body?.username);
  if (!checked.ok) return res.status(400).json({ error: checked.error });
  const { username } = checked;

  try {
    const existing = await pool.query('SELECT id FROM users WHERE LOWER(username) = LOWER($1)', [username]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'That name is already taken. Choose another one.' });
    }

    const result = await pool.query(
      'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username, token_version',
      [username, GUEST_PASSWORD_MARKER]
    );
    const user = result.rows[0];
    const token = await startSession({ ...user, isGuest: true });
    securityEvent('account_created', { req, userId: user.id, username: user.username, details: { guest: true } });
    countUsage('account_guest');

    res.status(201).json({ token, user: { id: user.id, username: user.username } });
  } catch (err) {
    // A request at the same time took the same name or e-mail address (unique constraint in the database)
    if (isUniqueViolation(err)) return res.status(409).json({ error: 'That name or email is already taken' });
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// PostgreSQL cannot search with this character, and would answer with an error
const NUL = '\0';

// Login
router.post('/login', async (req, res) => {
  const { username, password } = req.body ?? {};

  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password || username.length > 50 || password.length > 200 || username.includes(NUL)) {
    return res.status(400).json({ error: 'A username and a password are required' });
  }

  try {
    // Capital letters do not matter: no two accounts have names that differ only by them (users_username_lower_unique)
    const result = await pool.query('SELECT id, username, password_hash, token_version, avatar_emoji, avatar_color, avatar_image FROM users WHERE LOWER(username) = LOWER($1)', [username]);
    const user = result.rows[0];
    // The username is logged only if the account exists: a mistyped name may be a password entered by accident, and that
    // must not end up in the log
    const known = user ? { userId: user.id as number, username: user.username as string } : {};
    // Wrong passwords are counted for the account and not for the way its name was typed
    const account: string = user?.username ?? username;
    const lockedFor = loginLockedFor(account);
    if (lockedFor) {
      securityEvent('login_failed', { req, ...known, details: { reason: 'locked' } });
      res.setHeader('Retry-After', lockedFor);
      return res.status(429).json({ error: 'Too many wrong passwords for this account. Wait a moment and try again.' });
    }
    // The check is always done (even when the account does not exist), so the response time does not reveal
    // whether it exists. A guest account has no password, so it never matches.
    const validPassword = await verifyPassword(password, user?.password_hash);
    if (!user || !validPassword) {
      const justLocked = recordLoginFailure(account);
      securityEvent('login_failed', { req, ...known, details: { reason: user ? 'wrong_password' : 'unknown_user' } });
      if (justLocked) securityEvent('login_locked', { req, ...known });
      return res.status(401).json({ error: 'Wrong username or password' });
    }
    clearLoginFailures(account);

    if (needsRehash(user.password_hash)) {
      hashPassword(password)
        .then(hash => pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, user.id]))
        .catch(err => logger.error({ err }, 'updating the password hash failed'));
    }

    const token = await startSession({ ...user, isGuest: false });

    res.json({
      token,
      user: {
        id: user.id, username: user.username,
        avatarEmoji: user.avatar_emoji, avatarColor: user.avatar_color, avatarImage: user.avatar_image,
      },
    });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// ---------- Password reset ----------
// Requesting a reset link with a username or e-mail address. The answer is always the same and is sent at
// once, before the database query and the e-mail: neither the content of the answer nor the time it takes
// reveals whether the account exists. If the server cannot send e-mail at all, everyone is told so.
router.post('/forgot', (req, res) => {
  if (!mailAvailable()) return res.status(503).json({ error: 'The server can’t send email right now, so there is no way to get a reset link. Try again later.' });
  const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
  res.json({ ok: true, message: 'If the account has an email address, we sent a reset link to it.' });
  if (!identifier || identifier.length > 254 || identifier.includes(NUL)) return;
  sendResetLink(identifier, req).catch(err => logger.error({ err }, 'sending the reset link failed'));
});

// Setting a new password with the token from a reset link
router.post('/reset', async (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token : '';
  const passwordError = validatePassword(req.body?.password);
  if (passwordError) return res.status(400).json({ error: passwordError });
  if (!/^[a-f0-9]{64}$/.test(token)) return res.status(400).json({ error: 'The reset link is not valid' });

  try {
    // The username is not a good password here either. The link still works after a refused password.
    const owner = await pool.query<{ username: string }>(
      `SELECT u.username FROM password_resets r JOIN users u ON u.id = r.user_id
        WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now()`,
      [hashToken(token)]
    );
    const usedUp = () => res.status(400).json({ error: 'The reset link has expired or has already been used. Ask for a new one.' });
    if (!owner.rows[0]) return usedUp();
    const ownError = validatePassword(req.body.password, owner.rows[0].username);
    if (ownError) return res.status(400).json({ error: ownError });

    // The link is used and the password changed by the same statement: two requests at the same time with the same link cannot
    // both succeed, and a fault cannot use up the link without changing the password. The other links of the account end, too.
    const result = await pool.query<{ user_id: number }>(
      `WITH used AS (
         UPDATE password_resets SET used_at = now()
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id
       ), others AS (
         UPDATE password_resets r SET used_at = now() FROM used
          WHERE r.user_id = used.user_id AND r.token_hash <> $1 AND r.used_at IS NULL
       )
       UPDATE users SET password_hash = $2 FROM used WHERE users.id = used.user_id RETURNING users.id AS user_id`,
      [hashToken(token), await hashPassword(req.body.password)]
    );
    const reset = result.rows[0];
    if (!reset) return usedUp();
    // A reset often means that someone else got into the account: all devices are logged out
    await revokeTokens(reset.user_id);
    // They may also have asked to move the account to an address of their own
    await cancelEmailVerification(reset.user_id);
    // Many wrong passwords often come before a reset, and a lock from them must not refuse the new one
    clearLoginFailures(owner.rows[0].username);
    securityEvent('password_reset_completed', { req, userId: reset.user_id });
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// The e-mail verification link. Does not need a login, because the link may be opened on another device.
router.post('/verify-email', async (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token : '';
  try {
    const result = await confirmEmail(token);
    if (result.ok) {
      // The reset links went to the address that was used before
      await cancelResetLinks(result.userId);
      securityEvent('email_verified', { req, userId: result.userId });
      return res.json({ ok: true, email: result.email });
    }
    if (result.reason === 'taken') return res.status(409).json({ error: 'The address is already confirmed for another account' });
    res.status(400).json({ error: 'The confirmation link has expired or has already been used. Add the address again in your profile.' });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

export default router;