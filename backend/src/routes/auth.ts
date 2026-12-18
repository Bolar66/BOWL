import { Router } from 'express';
import { pool } from '../db/pool';
import { rateLimit } from '../middleware/rateLimit';
import crypto from 'crypto';
import { validateEmail, validatePassword, validateUsername } from '../utils/validation';
import { sendMail } from '../utils/mailer';
import { frontendOrigins } from '../web/frontendOrigin';
import { revokeTokens, signToken } from '../auth/tokens';
import { GUEST_PASSWORD_MARKER, hashPassword, needsRehash, verifyPassword } from '../auth/passwords';
import { clearLoginFailures, loginLockedFor, recordLoginFailure } from '../middleware/loginGuard';

const router = Router();

// Estää salasanojen arvailun ja tunnusten massaluonnin
router.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 30, message: 'Liikaa yrityksiä — odota hetki ja yritä uudelleen' }));

// Rekisteröinti
router.post('/register', async (req, res) => {
  const checked = validateUsername(req.body?.username, 3);
  if (!checked.ok) return res.status(400).json({ error: checked.error });
  const { username } = checked;
  const password = req.body?.password;
  const passwordError = validatePassword(password);
  if (passwordError) return res.status(400).json({ error: passwordError });
  const emailCheck = validateEmail(req.body?.email);
  if (!emailCheck.ok) return res.status(400).json({ error: emailCheck.error });
  const { email } = emailCheck;

  if (!username || !password) {
    return res.status(400).json({ error: 'Käyttäjätunnus ja salasana vaaditaan' });
  }
  if (username.length < 3 || username.length > 20) {
    return res.status(400).json({ error: 'Käyttäjätunnuksen pituus 3-20 merkkiä' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Salasanan pituus vähintään 6 merkkiä' });
  }

  try {
    const existing = await pool.query('SELECT id FROM users WHERE LOWER(username) = LOWER($1)', [username]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Käyttäjätunnus on jo käytössä' });
    }

    if (email) {
      const emailTaken = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [email]);
      if (emailTaken.rows.length > 0) return res.status(409).json({ error: 'Sähköposti on jo käytössä toisella tunnuksella' });
    }

    const passwordHash = await hashPassword(password);
    const result = await pool.query(
      'INSERT INTO users (username, password_hash, email) VALUES ($1, $2, $3) RETURNING id, username, token_version',
      [username, passwordHash, email]
    );

    const user = result.rows[0];
    const token = signToken(user);

    res.status(201).json({ token, user: { id: user.id, username: user.username } });
  } catch (err: any) {
    // Samanaikainen pyyntö ehti varata saman nimen tai sähköpostin (tietokannan yksikäsitteisyysehto)
    if (err?.code === '23505') return res.status(409).json({ error: 'Nimimerkki tai sähköposti on jo käytössä' });
    console.error(err);
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

// Vieraana pelaaminen: pelkkä nimimerkki, ei salasanaa. Tunnukselle tallennetaan merkintä
// salasanan paikalle (GUEST_PASSWORD_MARKER), joten sillä ei voi kirjautua salasanalla.

router.post('/guest', async (req, res) => {
  const checked = validateUsername(req.body?.username);
  if (!checked.ok) return res.status(400).json({ error: checked.error });
  const { username } = checked;

  if (username.length < 2 || username.length > 20) {
    return res.status(400).json({ error: 'Nimimerkin pituus 2–20 merkkiä' });
  }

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

    res.status(201).json({ token, user: { id: user.id, username: user.username } });
  } catch (err: any) {
    // Samanaikainen pyyntö ehti varata saman nimen tai sähköpostin (tietokannan yksikäsitteisyysehto)
    if (err?.code === '23505') return res.status(409).json({ error: 'Nimimerkki tai sähköposti on jo käytössä' });
    console.error(err);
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
      recordLoginFailure(username);
      return res.status(401).json({ error: 'Väärä käyttäjätunnus tai salasana' });
    }
    clearLoginFailures(username);

    if (needsRehash(user.password_hash)) {
      hashPassword(password)
        .then(hash => pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, user.id]))
        .catch(err => console.error('Salasanatiivisteen päivitys epäonnistui', err));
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
    console.error(err);
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

// ---------- Salasanan palautus ----------
const RESET_TTL_MS = 60 * 60 * 1000;
const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

// Palautuslinkin osoite tulee aina palvelimen asetuksista. Pyynnön Origin- tai Host-otsakkeeseen ei
// luoteta: muuten hyökkääjä voisi pyytää palautuksen toisen tunnukselle omalla otsakkeellaan, jolloin
// uhrin sähköpostiin tulisi linkki hyökkääjän sivulle ja palautustunniste päätyisi hänelle.
function resetLinkOrigin(): string | null {
  const configured = process.env.APP_URL || frontendOrigins()[0];
  if (configured) return configured.replace(/\/+$/, '');
  return process.env.NODE_ENV === 'production' ? null : 'http://localhost:5173';
}

async function sendResetLink(identifier: string) {
  const result = await pool.query(
    'SELECT id, username, email FROM users WHERE email IS NOT NULL AND (LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($1))',
    [identifier]
  );
  const user = result.rows[0];
  if (!user) return;
  const origin = resetLinkOrigin();
  if (!origin) {
    console.error('Palautuslinkkiä ei lähetetty: APP_URL tai FRONTEND_URL puuttuu');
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
  sendResetLink(identifier).catch(err => console.error('Palautuslinkin lähetys epäonnistui', err));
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
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

export default router;