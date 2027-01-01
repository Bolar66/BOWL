import { Router, Response } from 'express';
import { pool } from '../db/pool';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { sensitiveLimit } from '../middleware/rateLimit';
import { hasVisibleText, isEmoji, validateEmail, validatePassword, validateUsername } from '../utils/validation';
import { getFiftyTwoStats, getFlagStats, getHoldemStats, getLastCardStats, getTriviaStats, getUserStats, parseRange } from '../db/statsQueries';
import { assignFriendCode } from '../utils/friendCode';
import { forgetUser, renewSession, revokeTokens, startSession, type TokenUser } from '../auth/tokens';
import { GUEST_PASSWORD_MARKER, hashPassword, verifyPassword } from '../auth/passwords';
import { isUniqueViolation } from '../utils/errors';
import { cancelEmailVerification, refuseVerification, requestEmailVerification } from '../auth/emailVerification';
import { cancelResetLinks } from '../auth/passwordReset';
import { mailAvailable } from '../utils/mailer';
import { securityEvent } from '../security/events';
import { isLook } from '../../../shared/puppet';

const router = Router();
const MAX_IMAGE_LENGTH = 200_000;
const MAX_BANNER_LENGTH = 400_000;
const MAX_BIO_LENGTH = 80;
const IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

interface ProfileRow {
  id: number;
  username: string;
  password_hash: string;
  token_version: number;
  email: string | null;
  avatar_emoji: string | null;
  avatar_color: string | null;
  avatar_image: string | null;
  puppet: string | null;
  friend_code: string | null;
  bio: string | null;
  banner_image: string | null;
  created_at: Date;
  pending_email: string | null;
}

const tokenUser = (row: ProfileRow): TokenUser => ({
  id: row.id, username: row.username, token_version: row.token_version, isGuest: row.password_hash === GUEST_PASSWORD_MARKER,
});

function toProfile(row: ProfileRow) {
  return {
    id: row.id,
    username: row.username,
    isGuest: row.password_hash === GUEST_PASSWORD_MARKER,
    avatarEmoji: row.avatar_emoji,
    avatarColor: row.avatar_color,
    avatarImage: row.avatar_image,
    puppet: row.puppet,
    email: row.email,
    pendingEmail: row.pending_email,
    friendCode: row.password_hash === GUEST_PASSWORD_MARKER ? null : row.friend_code,
    bio: row.bio,
    bannerImage: row.banner_image,
    createdAt: row.created_at,
  };
}

async function loadUser(userId: number): Promise<ProfileRow | null> {
  const result = await pool.query(
    // pending_email: a new address waiting for verification (shown only to the owner)
    `SELECT id, username, password_hash, token_version, email, avatar_emoji, avatar_color, avatar_image, puppet, friend_code, bio, banner_image, created_at,
            (SELECT v.email FROM email_verifications v WHERE v.user_id = users.id AND v.expires_at > now() ORDER BY v.created_at DESC LIMIT 1) AS pending_email
       FROM users WHERE id = $1`,
    [userId]
  );
  return result.rows[0] ?? null;
}

// Sensitive changes (e-mail, account deletion) need the current password. A login token alone is therefore
// not enough to change the e-mail address and take over the account with a reset link. Guests have no
// password, so they are not asked for one. A wrong password in a sensitive action is logged: it may mean that
// someone is trying to use a stolen login token
async function confirmPassword(req: AuthRequest, action: string): Promise<'ok' | 'wrong' | 'missing-user'> {
  const user = await loadUser(req.userId!);
  if (!user) return 'missing-user';
  if (user.password_hash === GUEST_PASSWORD_MARKER) return 'ok';
  const currentPassword: unknown = req.body?.currentPassword;
  const ok = typeof currentPassword === 'string' && currentPassword.length <= 200 && await verifyPassword(currentPassword, user.password_hash);
  if (!ok) securityEvent('password_check_failed', { req, userId: req.userId, username: req.username, details: { action } });
  return ok ? 'ok' : 'wrong';
}

// Own profile and statistics (?range=all|last5|last20|30d)
router.get('/me', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const user = await loadUser(req.userId!);
    if (!user) return res.status(404).json({ error: 'User not found' });
    // A registered account gets a friend code the first time
    if (!user.friend_code && user.password_hash !== GUEST_PASSWORD_MARKER) {
      user.friend_code = await assignFriendCode(user.id);
    }
    const range = parseRange(req.query.range);
    const [stats, flagStats, triviaStats, lastCardStats, fiftyTwoStats, holdemStats] = await Promise.all([
      getUserStats(req.userId!, range, { includeOpponents: true }),
      getFlagStats(req.userId!, range),
      getTriviaStats(req.userId!, range),
      getLastCardStats(req.userId!, range),
      getFiftyTwoStats(req.userId!, range),
      getHoldemStats(req.userId!, range),
    ]);
    res.json({ profile: toProfile(user), stats, flagStats, triviaStats, lastCardStats, fiftyTwoStats, holdemStats });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// Replacing the friend code with a new one (the old one stops working)
router.post('/friend-code', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const user = await loadUser(req.userId!);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (user.password_hash === GUEST_PASSWORD_MARKER) return res.status(403).json({ error: 'A friend code needs an account' });
    const friendCode = await assignFriendCode(user.id);
    res.json({ friendCode });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// Editing the username and profile picture
router.patch('/me', authenticateToken, sensitiveLimit, async (req: AuthRequest, res: Response) => {
  const { username, avatarEmoji, avatarColor, avatarImage, puppet, email, bio, bannerImage } = req.body ?? {};
  const updates: string[] = [];
  const values: unknown[] = [];
  const set = (column: string, value: unknown) => { values.push(value); updates.push(`${column} = $${values.length}`); };
  let newEmail: string | null = null;

  try {
    if (username !== undefined) {
      const checked = validateUsername(username);
      if (!checked.ok) return res.status(400).json({ error: checked.error });
      const name = checked.username;
      const taken = await pool.query('SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND id <> $2', [name, req.userId]);
      if (taken.rows.length > 0) return res.status(409).json({ error: 'That name is already taken' });
      set('username', name);
    }
    if (email !== undefined) {
      const checked = validateEmail(email);
      if (!checked.ok) return res.status(400).json({ error: checked.error });
      const current = await loadUser(req.userId!);
      if (current && (current.email ?? null) !== checked.email) {
        if (checked.email !== null && !mailAvailable()) {
          return res.status(503).json({ error: 'The server can’t send email right now, so the address can’t be confirmed. Try again later.' });
        }
        const confirmed = await confirmPassword(req, 'email_change');
        if (confirmed === 'wrong') return res.status(403).json({ error: 'Changing the email needs your current password', field: 'currentPassword' });
        // Removing the address takes effect at once. A new address waits for verification, and the old one
        // stays in use until then. The answer does not reveal whether the new address is already in use.
        if (checked.email === null) {
          set('email', null);
          await cancelEmailVerification(req.userId!);
          await cancelResetLinks(req.userId!);
          securityEvent('email_removed', { req, userId: req.userId, username: req.username });
        } else {
          newEmail = checked.email;
        }
      } else if (current?.pending_email) {
        // Back to the address in use: the waiting one is given up
        await cancelEmailVerification(req.userId!);
      }
    }
    if (avatarEmoji !== undefined) {
      if (avatarEmoji !== null && !isEmoji(avatarEmoji)) {
        return res.status(400).json({ error: 'Invalid emoji' });
      }
      set('avatar_emoji', avatarEmoji);
    }
    if (avatarColor !== undefined) {
      if (avatarColor !== null && (typeof avatarColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(avatarColor))) {
        return res.status(400).json({ error: 'Invalid colour' });
      }
      set('avatar_color', avatarColor);
    }
    if (avatarImage !== undefined) {
      if (avatarImage !== null && (
        typeof avatarImage !== 'string'
        || !IMAGE_DATA_URL.test(avatarImage)
        || avatarImage.length > MAX_IMAGE_LENGTH
      )) {
        return res.status(400).json({ error: 'The picture is too large or in the wrong format' });
      }
      set('avatar_image', avatarImage);
    }
    if (puppet !== undefined) {
      if (puppet !== null && !isLook(puppet)) return res.status(400).json({ error: 'Invalid puppet' });
      set('puppet', puppet);
    }
    if (bio !== undefined) {
      if (bio !== null && typeof bio !== 'string') return res.status(400).json({ error: 'Invalid bio' });
      // Removes control characters and invisible characters, turns line breaks into spaces
      const clean = typeof bio === 'string'
        // eslint-disable-next-line no-control-regex -- removing control characters is the purpose of this expression
        ? bio.replace(/[\u0000-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()
        : '';
      if (clean.length > MAX_BIO_LENGTH) return res.status(400).json({ error: `The bio can have at most ${MAX_BIO_LENGTH} characters` });
      // A bio with nothing to see (e.g. only Hangul fillers) is the same as no bio
      set('bio', hasVisibleText(clean) ? clean : null);
    }
    if (bannerImage !== undefined) {
      if (bannerImage !== null && (typeof bannerImage !== 'string' || !IMAGE_DATA_URL.test(bannerImage) || bannerImage.length > MAX_BANNER_LENGTH)) {
        return res.status(400).json({ error: 'The cover picture is too large or in the wrong format' });
      }
      set('banner_image', bannerImage);
    }

    // Before anything is saved, so that the player can correct the form and save it again
    const refusal = newEmail && refuseVerification(req.userId!, newEmail, req);
    if (refusal) return res.status(429).json({ error: refusal });

    if (updates.length > 0) {
      values.push(req.userId);
      await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = $${values.length}`, values);
    }

    // The name may have changed just now
    let user = await loadUser(req.userId!);
    if (user && newEmail) {
      await requestEmailVerification(user.id, user.username, newEmail);
      securityEvent('email_change_requested', { req, userId: user.id, username: user.username });
      user = await loadUser(user.id);
    }
    // The account was deleted on another device at the same time
    if (!user) return res.status(404).json({ error: 'User not found' });
    // The username is part of the token, so a fresh token is always issued
    const token = await renewSession(tokenUser(user), req.sessionId ?? null);
    if (!token) return res.status(401).json({ error: 'Your login has expired. Please log in again.' });
    res.json({ profile: toProfile(user), token });
  } catch (err) {
    // A change at the same time took the same name
    if (isUniqueViolation(err)) return res.status(409).json({ error: 'That name is already taken' });
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// The confirmation link once more, to the address that is waiting for it. The address is not changed, so no password is asked.
router.post('/email/resend', authenticateToken, sensitiveLimit, async (req: AuthRequest, res: Response) => {
  try {
    const user = await loadUser(req.userId!);
    if (!user?.pending_email) return res.status(409).json({ error: 'No address is waiting for confirmation. The link may have expired: add the address again.' });
    if (!mailAvailable()) return res.status(503).json({ error: 'The server can’t send email right now. Try again later.' });
    const refusal = refuseVerification(user.id, user.pending_email, req);
    if (refusal) return res.status(429).json({ error: refusal });
    await requestEmailVerification(user.id, user.username, user.pending_email);
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// Setting a password: a guest saves their profile, or a regular user changes the password
router.post('/password', authenticateToken, sensitiveLimit, async (req: AuthRequest, res: Response) => {
  const { password, currentPassword } = req.body ?? {};
  const passwordError = validatePassword(password, req.username);
  if (passwordError) return res.status(400).json({ error: passwordError });

  try {
    const user = await loadUser(req.userId!);
    if (!user) return res.status(404).json({ error: 'User not found' });

    // A guest has no password and sets the first one. Otherwise the current password is checked. (CodeQL
    // flagged this condition because user input affects it; it is the password check itself.)
    const isGuest = user.password_hash === GUEST_PASSWORD_MARKER;
    if (!isGuest) {
      const valid = typeof currentPassword === 'string' && currentPassword.length <= 200 && await verifyPassword(currentPassword, user.password_hash);
      if (!valid) {
        securityEvent('password_check_failed', { req, userId: req.userId, username: req.username, details: { action: 'password_change' } });
        return res.status(403).json({ error: 'The current password is wrong', field: 'currentPassword' });
      }
    }

    const hash = await hashPassword(password);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.userId]);
    // Changing the password logs out the other devices; this device gets a new token
    await revokeTokens(req.userId!);
    // Somebody who knew the old password may have asked for a link to an address of their own. A guest had no password that
    // anybody could have known, and may be waiting for the link.
    if (!isGuest) await Promise.all([cancelEmailVerification(req.userId!), cancelResetLinks(req.userId!)]);
    securityEvent(isGuest ? 'password_set' : 'password_changed', { req, userId: req.userId, username: req.username });
    const updated = await loadUser(req.userId!);
    if (!updated) return res.status(404).json({ error: 'User not found' });
    res.json({ profile: toProfile(updated), token: await startSession(tokenUser(updated)) });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// Permanent deletion of the account and all its data (GDPR: the right to be forgotten). Foreign keys in the
// database delete the user's game rows, picks and statistics (ON DELETE CASCADE).
router.delete('/me', authenticateToken, sensitiveLimit, async (req: AuthRequest, res: Response) => {
  try {
    const confirmed = await confirmPassword(req, 'account_delete');
    if (confirmed === 'wrong') return res.status(403).json({ error: 'Deleting the account needs your current password', field: 'currentPassword' });
    await pool.query('DELETE FROM users WHERE id = $1', [req.userId]);
    forgetUser(req.userId!);
    securityEvent('account_deleted', { req, userId: req.userId, username: req.username });
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

export default router;
