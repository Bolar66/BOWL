import { Router, type Request } from 'express';
import { pool } from '../db/pool';
import { rateLimit } from '../middleware/rateLimit';
import crypto from 'crypto';
import { validateEmail, validatePassword, validateUsername } from '../utils/validation';
import { sendMail } from '../utils/mailer';
import { appLinkOrigin } from '../web/frontendOrigin';
import { confirmEmail, hashToken, requestEmailVerification } from '../auth/emailVerification';
import { revokeTokens, signToken } from '../auth/tokens';
import { GUEST_PASSWORD_MARKER, hashPassword, needsRehash, verifyPassword } from '../auth/passwords';
import { clearLoginFailures, loginLockedFor, recordLoginFailure } from '../middleware/loginGuard';
import { isUniqueViolation } from '../utils/errors';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { logger } from '../utils/logger';
import { securityEvent } from '../security/events';
import { countUsage } from '../usage/counters';

const router = Router();

// Tunnisteen uusinta. Vaatii voimassa olevan (ei mitätöidyn) tunnisteen, joten vanhentunutta tai
// salasanan vaihdon jälkeen mitätöityä tunnistetta ei voi uusia. Ennen yleistä pyyntörajaa, koska
// frontend kutsuu tätä itsestään eikä se ole arvailun kohde.
router.post('/refresh', authenticateToken, async (req: AuthRequest, res) => {
  try {
    const result = await pool.query('SELECT id, username, token_version FROM users WHERE id = $1', [req.userId]);
    const user = result.rows[0];
    if (!user) return res.status(401).json({ error: 'Kirjautuminen on vanhentunut, kirjaudu uudelleen' });
    res.json({ token: signToken(user) });
  } catch (err) {
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

// Estää salasanojen arvailun ja tunnusten massaluonnin
router.use(rateLimit({ name: 'auth', windowMs: 15 * 60 * 1000, max: 30, message: 'Liikaa yrityksiä — odota hetki ja yritä uudelleen' }));

// Rekisteröinti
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

  try {
    const existing = await pool.query('SELECT id FROM users WHERE LOWER(username) = LOWER($1)', [username]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Käyttäjätunnus on jo käytössä' });
    }

    const passwordHash = await hashPassword(password);
    // Sähköposti ei tallennu suoraan: se odottaa vahvistusta (ks. auth/emailVerification.ts).
    // Vastaus on sama, oli osoite jo toisen käytössä tai ei.
    const result = await pool.query(
      'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username, token_version',
      [username, passwordHash]
    );

    const user = result.rows[0];
    const token = signToken(user);

    securityEvent('account_created', { req, userId: user.id, username: user.username, details: { guest: false } });
    countUsage('account_registered');
    if (email) await requestEmailVerification(user.id, user.username, email);
    res.status(201).json({ token, user: { id: user.id, username: user.username }, emailPending: !!email });
  } catch (err) {
    // Samanaikainen pyyntö ehti varata saman nimen (tietokannan yksikäsitteisyysehto)
    if (isUniqueViolation(err)) return res.status(409).json({ error: 'Nimimerkki on jo käytössä' });
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

// Vieraana pelaaminen: pelkkä nimimerkki, ei salasanaa. Tunnukselle tallennetaan merkintä
// salasanan paikalle (GUEST_PASSWORD_MARKER), joten sillä ei voi kirjautua salasanalla.

router.post('/guest', async (req, res) => {
  const checked = validateUsername(req.body?.username);
  if (!checked.ok) return res.status(400).json({ error: checked.error });
  const { username } = checked;

  try {
    const existing = await pool.query('SELECT id FROM users WHERE LOWER(username) = LOWER($1)', [username]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Nimimerkki on jo käytössä — valitse toinen' });
    }

    const result = await pool.query(
      'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username, token_version',
      [username, GUEST_PASSWORD_MARKER]
    );
    const user = result.rows[0];
    const token = signToken(user);
    securityEvent('account_created', { req, userId: user.id, username: user.username, details: { guest: true } });
    countUsage('account_guest');

    res.status(201).json({ token, user: { id: user.id, username: user.username } });
  } catch (err) {
    // Samanaikainen pyyntö ehti varata saman nimen tai sähköpostin (tietokannan yksikäsitteisyysehto)
    if (isUniqueViolation(err)) return res.status(409).json({ error: 'Nimimerkki tai sähköposti on jo käytössä' });
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

// Kirjautuminen
router.post('/login', async (req, res) => {
  const { username, password } = req.body ?? {};

  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password || username.length > 50 || password.length > 200) {
    return res.status(400).json({ error: 'Käyttäjätunnus ja salasana vaaditaan' });
  }

  const lockedFor = loginLockedFor(username);
  if (lockedFor) {
    securityEvent('login_failed', { req, username, details: { reason: 'locked' } });
    res.setHeader('Retry-After', lockedFor);
    return res.status(429).json({ error: 'Liian monta väärää salasanaa tälle tunnukselle — odota hetki ja yritä uudelleen' });
  }

  try {
    const result = await pool.query('SELECT id, username, password_hash, token_version, avatar_emoji, avatar_color, avatar_image FROM users WHERE username = $1', [username]);
    const user = result.rows[0];
    // Tarkistus tehdään aina (myös kun tunnusta ei ole), jottei vastausajasta näe tunnuksen olemassaoloa.
    // Vierastunnuksella ei ole salasanaa, joten se ei koskaan täsmää.
    const validPassword = await verifyPassword(password, user?.password_hash);
    if (!user || !validPassword) {
      const justLocked = recordLoginFailure(username);
      // Nimimerkki kirjataan sellaisenaan vain, jos tunnus on olemassa: väärin kirjoitettu nimi voi
      // olla vahingossa syötetty salasana, eikä sitä haluta lokiin
      const known = user ? { userId: user.id as number, username: user.username as string } : {};
      securityEvent('login_failed', { req, ...known, details: { reason: user ? 'wrong_password' : 'unknown_user' } });
      if (justLocked) securityEvent('login_locked', { req, ...known });
      return res.status(401).json({ error: 'Väärä käyttäjätunnus tai salasana' });
    }
    clearLoginFailures(username);

    if (needsRehash(user.password_hash)) {
      hashPassword(password)
        .then(hash => pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, user.id]))
        .catch(err => logger.error({ err }, 'Salasanatiivisteen päivitys epäonnistui'));
    }

    const token = signToken(user);

    res.json({
      token,
      user: {
        id: user.id, username: user.username,
        avatarEmoji: user.avatar_emoji, avatarColor: user.avatar_color, avatarImage: user.avatar_image,
      },
    });
  } catch (err) {
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

// ---------- Salasanan palautus ----------
const RESET_TTL_MS = 60 * 60 * 1000;

async function sendResetLink(identifier: string, req: Request) {
  const result = await pool.query(
    'SELECT id, username, email FROM users WHERE email IS NOT NULL AND (LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($1))',
    [identifier]
  );
  const user = result.rows[0];
  if (!user) return;
  securityEvent('password_reset_requested', { req, userId: user.id, username: user.username });
  const origin = appLinkOrigin();
  if (!origin) {
    logger.error('Palautuslinkkiä ei lähetetty: APP_URL tai FRONTEND_URL puuttuu');
    return;
  }
  const token = crypto.randomBytes(32).toString('hex');
  await pool.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [user.id]);
  await pool.query(
    'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [user.id, hashToken(token), new Date(Date.now() + RESET_TTL_MS)]
  );
  await sendMail(
    user.email,
    'BOWL — salasanan palautus',
    `Hei ${user.username}!\n\nVoit asettaa uuden salasanan tästä linkistä (voimassa tunnin):\n${origin}/palauta?token=${token}\n\nJos et pyytänyt palautusta, voit jättää tämän viestin huomiotta.`
  );
}

// Palautuslinkin pyyntö nimimerkillä tai sähköpostilla. Vastaus on aina sama ja lähtee heti,
// ennen tietokantahakua ja sähköpostin lähetystä: näin tunnusten olemassaoloa ei voi päätellä
// vastauksen sisällöstä eikä sen kestosta.
router.post('/forgot', (req, res) => {
  const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
  res.json({ ok: true, message: 'Jos tunnukseen on liitetty sähköposti, lähetimme sinne palautuslinkin.' });
  if (!identifier || identifier.length > 254) return;
  sendResetLink(identifier, req).catch(err => logger.error({ err }, 'Palautuslinkin lähetys epäonnistui'));
});

// Uuden salasanan asetus palautuslinkin tunnisteella
router.post('/reset', async (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token : '';
  const passwordError = validatePassword(req.body?.password);
  if (passwordError) return res.status(400).json({ error: passwordError });
  if (!/^[a-f0-9]{64}$/.test(token)) return res.status(400).json({ error: 'Palautuslinkki on virheellinen' });

  try {
    // Tunniste merkitään käytetyksi samalla kyselyllä, jolla se tarkistetaan. Näin kaksi
    // samanaikaista pyyntöä samalla linkillä ei voi molempia onnistua (kilpatilanne).
    const result = await pool.query(
      `UPDATE password_resets SET used_at = now()
        WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
        RETURNING user_id`,
      [hashToken(token)]
    );
    const reset = result.rows[0];
    if (!reset) return res.status(400).json({ error: 'Palautuslinkki on vanhentunut tai jo käytetty. Pyydä uusi linkki.' });

    const passwordHash = await hashPassword(req.body.password);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, reset.user_id]);
    await pool.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [reset.user_id]);
    // Palautus tarkoittaa usein, että joku muu on päässyt tiliin: kaikki laitteet kirjataan ulos
    await revokeTokens(reset.user_id);
    securityEvent('password_reset_completed', { req, userId: reset.user_id });
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

// Sähköpostin vahvistuslinkki. Ei vaadi kirjautumista, koska linkki voidaan avata eri laitteella.
router.post('/verify-email', async (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token : '';
  try {
    const result = await confirmEmail(token);
    if (result.ok) {
      securityEvent('email_verified', { req, userId: result.userId });
      return res.json({ ok: true, email: result.email });
    }
    if (result.reason === 'taken') return res.status(409).json({ error: 'Osoite on jo vahvistettu toiselle tunnukselle' });
    res.status(400).json({ error: 'Vahvistuslinkki on vanhentunut tai jo käytetty. Lisää osoite uudelleen profiilissa.' });
  } catch (err) {
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

export default router;