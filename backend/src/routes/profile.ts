import { Router, Response } from 'express';
import { pool } from '../db/pool';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { sensitiveLimit } from '../middleware/rateLimit';
import { validateEmail, validatePassword, validateUsername } from '../utils/validation';
import { getFlagStats, getUserStats, parseRange } from '../db/statsQueries';
import { assignFriendCode } from '../utils/friendCode';
import { forgetUser, revokeTokens, signToken } from '../auth/tokens';
import { GUEST_PASSWORD_MARKER, hashPassword, verifyPassword } from '../auth/passwords';
import { isUniqueViolation } from '../utils/errors';
import { cancelEmailVerification, requestEmailVerification } from '../auth/emailVerification';
import { securityEvent } from '../security/events';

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
  friend_code: string | null;
  bio: string | null;
  banner_image: string | null;
  created_at: Date;
  pending_email: string | null;
}

function toProfile(row: ProfileRow) {
  return {
    id: row.id,
    username: row.username,
    isGuest: row.password_hash === GUEST_PASSWORD_MARKER,
    avatarEmoji: row.avatar_emoji,
    avatarColor: row.avatar_color,
    avatarImage: row.avatar_image,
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
    // pending_email: vahvistusta odottava uusi osoite (näytetään vain omistajalle)
    `SELECT id, username, password_hash, token_version, email, avatar_emoji, avatar_color, avatar_image, friend_code, bio, banner_image, created_at,
            (SELECT v.email FROM email_verifications v WHERE v.user_id = users.id AND v.expires_at > now() ORDER BY v.created_at DESC LIMIT 1) AS pending_email
       FROM users WHERE id = $1`,
    [userId]
  );
  return result.rows[0] ?? null;
}

// Arkaluonteiset muutokset (sähköposti, tilin poisto) vaativat nykyisen salasanan. Pelkällä
// kirjautumistunnisteella ei siis voi vaihtaa sähköpostia ja kaapata tiliä palautuslinkillä.
// Vierailla ei ole salasanaa, joten heiltä sitä ei kysytä.
// Väärä salasana arkaluonteisessa toiminnossa kirjataan: se voi tarkoittaa, että joku yrittää
// käyttää varastettua kirjautumistunnistetta
async function confirmPassword(req: AuthRequest, action: string): Promise<'ok' | 'wrong' | 'missing-user'> {
  const user = await loadUser(req.userId!);
  if (!user) return 'missing-user';
  if (user.password_hash === GUEST_PASSWORD_MARKER) return 'ok';
  const currentPassword: unknown = req.body?.currentPassword;
  const ok = typeof currentPassword === 'string' && currentPassword.length <= 200 && await verifyPassword(currentPassword, user.password_hash);
  if (!ok) securityEvent('password_check_failed', { req, userId: req.userId, username: req.username, details: { action } });
  return ok ? 'ok' : 'wrong';
}

// Oma profiili ja tilastot (?range=all|last5|last20|30d)
router.get('/me', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const user = await loadUser(req.userId!);
    if (!user) return res.status(404).json({ error: 'Käyttäjää ei löytynyt' });
    // Tunnukselliselle annetaan kaverikoodi ensimmäisellä kerralla
    if (!user.friend_code && user.password_hash !== GUEST_PASSWORD_MARKER) {
      user.friend_code = await assignFriendCode(user.id);
    }
    const range = parseRange(req.query.range);
    const [stats, flagStats] = await Promise.all([
      getUserStats(req.userId!, range, { includeOpponents: true }),
      getFlagStats(req.userId!, range),
    ]);
    res.json({ profile: toProfile(user), stats, flagStats });
  } catch (err) {
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

// Kaverikoodin vaihto uuteen (vanha lakkaa toimimasta)
router.post('/friend-code', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const user = await loadUser(req.userId!);
    if (!user) return res.status(404).json({ error: 'Käyttäjää ei löytynyt' });
    if (user.password_hash === GUEST_PASSWORD_MARKER) return res.status(403).json({ error: 'Kaverikoodi vaatii tunnuksen' });
    const friendCode = await assignFriendCode(user.id);
    res.json({ friendCode });
  } catch (err) {
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

// Nimimerkin ja profiilikuvan muokkaus
router.patch('/me', authenticateToken, sensitiveLimit, async (req: AuthRequest, res: Response) => {
  const { username, avatarEmoji, avatarColor, avatarImage, email, bio, bannerImage } = req.body ?? {};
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
      if (taken.rows.length > 0) return res.status(409).json({ error: 'Nimimerkki on jo käytössä' });
      set('username', name);
    }
    if (email !== undefined) {
      const checked = validateEmail(email);
      if (!checked.ok) return res.status(400).json({ error: checked.error });
      const current = await loadUser(req.userId!);
      if (current && (current.email ?? null) !== checked.email) {
        const confirmed = await confirmPassword(req, 'email_change');
        if (confirmed === 'wrong') return res.status(403).json({ error: 'Sähköpostin vaihto vaatii nykyisen salasanan', field: 'currentPassword' });
        // Osoitteen poisto tapahtuu heti. Uusi osoite odottaa vahvistusta, ja vanha pysyy käytössä
        // siihen asti. Vastaus ei kerro, onko uusi osoite jo toisen käytössä.
        if (checked.email === null) {
          set('email', null);
          await cancelEmailVerification(req.userId!);
          securityEvent('email_removed', { req, userId: req.userId, username: req.username });
        } else {
          newEmail = checked.email;
        }
      }
    }
    if (avatarEmoji !== undefined) {
      if (avatarEmoji !== null && (typeof avatarEmoji !== 'string' || avatarEmoji.length > 16)) {
        return res.status(400).json({ error: 'Virheellinen emoji' });
      }
      set('avatar_emoji', avatarEmoji);
    }
    if (avatarColor !== undefined) {
      if (avatarColor !== null && !/^#[0-9a-fA-F]{6}$/.test(avatarColor)) {
        return res.status(400).json({ error: 'Virheellinen väri' });
      }
      set('avatar_color', avatarColor);
    }
    if (avatarImage !== undefined) {
      if (avatarImage !== null && (
        typeof avatarImage !== 'string'
        || !IMAGE_DATA_URL.test(avatarImage)
        || avatarImage.length > MAX_IMAGE_LENGTH
      )) {
        return res.status(400).json({ error: 'Kuva on liian suuri tai väärää muotoa' });
      }
      set('avatar_image', avatarImage);
    }
    if (bio !== undefined) {
      if (bio !== null && typeof bio !== 'string') return res.status(400).json({ error: 'Virheellinen bio' });
      // Ohjausmerkit ja näkymättömät merkit pois, rivinvaihdot välilyönneiksi
      const clean = typeof bio === 'string'
        // eslint-disable-next-line no-control-regex -- ohjausmerkkien poisto on tämän säännöllisen lausekkeen tarkoitus
        ? bio.replace(/[\u0000-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()
        : '';
      if (clean.length > MAX_BIO_LENGTH) return res.status(400).json({ error: `Bio voi olla enintään ${MAX_BIO_LENGTH} merkkiä` });
      set('bio', clean || null);
    }
    if (bannerImage !== undefined) {
      if (bannerImage !== null && (typeof bannerImage !== 'string' || !IMAGE_DATA_URL.test(bannerImage) || bannerImage.length > MAX_BANNER_LENGTH)) {
        return res.status(400).json({ error: 'Taustakuva on liian suuri tai väärää muotoa' });
      }
      set('banner_image', bannerImage);
    }

    if (updates.length > 0) {
      values.push(req.userId);
      await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = $${values.length}`, values);
    }

    if (newEmail) {
      await requestEmailVerification(req.userId!, req.username!, newEmail);
      securityEvent('email_change_requested', { req, userId: req.userId, username: req.username });
    }

    const user = await loadUser(req.userId!);
    // Tili poistettiin samaan aikaan toisella laitteella
    if (!user) return res.status(404).json({ error: 'Käyttäjää ei löytynyt' });
    // Nimimerkki on mukana tunnisteessa, joten annetaan aina tuore tunniste
    res.json({ profile: toProfile(user), token: signToken(user) });
  } catch (err) {
    // Samanaikainen muutos ehti varata saman nimen
    if (isUniqueViolation(err)) return res.status(409).json({ error: 'Nimimerkki on jo käytössä' });
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

// Salasanan asetus: vieras tallentaa profiilinsa, tai tavallinen käyttäjä vaihtaa salasanan
router.post('/password', authenticateToken, sensitiveLimit, async (req: AuthRequest, res: Response) => {
  const { password, currentPassword } = req.body ?? {};
  const passwordError = validatePassword(password, req.username);
  if (passwordError) return res.status(400).json({ error: passwordError });

  try {
    const user = await loadUser(req.userId!);
    if (!user) return res.status(404).json({ error: 'Käyttäjää ei löytynyt' });

    // Vieraalla ei ole salasanaa: hän asettaa ensimmäisen. Muuten nykyinen salasana tarkistetaan.
    // (CodeQL merkitsi tämän ehdon, koska käyttäjän syöte vaikuttaa siihen; se on itse salasanan tarkistus.)
    const isGuest = user.password_hash === GUEST_PASSWORD_MARKER;
    if (!isGuest) {
      const valid = typeof currentPassword === 'string' && currentPassword.length <= 200 && await verifyPassword(currentPassword, user.password_hash);
      if (!valid) {
        securityEvent('password_check_failed', { req, userId: req.userId, username: req.username, details: { action: 'password_change' } });
        return res.status(403).json({ error: 'Nykyinen salasana on väärin', field: 'currentPassword' });
      }
    }

    const hash = await hashPassword(password);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.userId]);
    // Salasanan vaihto kirjaa muut laitteet ulos; tämä laite saa uuden tunnisteen
    await revokeTokens(req.userId!);
    securityEvent(isGuest ? 'password_set' : 'password_changed', { req, userId: req.userId, username: req.username });
    const updated = await loadUser(req.userId!);
    if (!updated) return res.status(404).json({ error: 'Käyttäjää ei löytynyt' });
    res.json({ profile: toProfile(updated), token: signToken(updated) });
  } catch (err) {
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

// Tilin ja kaikkien tietojen pysyvä poisto (GDPR: oikeus tulla unohdetuksi).
// Tietokannan viiteavaimet poistavat käyttäjän pelirivit, valinnat ja tilastot (ON DELETE CASCADE).
router.delete('/me', authenticateToken, sensitiveLimit, async (req: AuthRequest, res: Response) => {
  try {
    const confirmed = await confirmPassword(req, 'account_delete');
    if (confirmed === 'wrong') return res.status(403).json({ error: 'Tilin poisto vaatii nykyisen salasanan', field: 'currentPassword' });
    await pool.query('DELETE FROM users WHERE id = $1', [req.userId]);
    forgetUser(req.userId!);
    securityEvent('account_deleted', { req, userId: req.userId, username: req.username });
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

export default router;
