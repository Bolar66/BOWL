import crypto from 'crypto';
import { pool } from '../db/pool';
import { sendMail } from '../utils/mailer';
import { isUniqueViolation } from '../utils/errors';
import { appLinkOrigin } from '../web/frontendOrigin';
import { logger } from '../utils/logger';

// Sähköpostin vahvistus. Osoite otetaan käyttöön (users.email) vasta, kun käyttäjä avaa linkin.
//
// Rekisteröinti ja profiili eivät kerro, onko osoite jo toisen tunnuksen käytössä: vastaus ja
// "odottaa vahvistusta" -tila näyttävät aina samalta. Jos osoite on varattu, sen omistajalle
// lähetetään ilmoitus, eikä vahvistuslinkkiä anneta kenellekään. Näin osoitteen omistaja tietää
// asiasta, mutta muut eivät voi selvittää, kenellä on tunnus palvelussa.

export const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
// Sama käyttäjä voi laukaista enintään yhden viestin minuutissa (ettei toisen postilaatikkoa voi täyttää)
const MAIL_COOLDOWN_MS = 60 * 1000;
const lastMailAt = new Map<number, number>();

export const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

const send = (to: string, subject: string, text: string) => {
  sendMail(to, subject, text).catch(err => logger.error({ err }, 'Vahvistusviestin lähetys epäonnistui'));
};

// Luo odottavan vahvistuksen ja lähettää viestin taustalla. Kun funktio palaa, profiili näyttää jo
// "odottaa vahvistusta" -tilan; viestin lähetyksen kesto tai virhe ei näy vastauksessa.
export async function requestEmailVerification(userId: number, username: string, email: string): Promise<void> {
  const now = Date.now();
  if ((lastMailAt.get(userId) ?? 0) > now - MAIL_COOLDOWN_MS) return;
  lastMailAt.set(userId, now);
  if (lastMailAt.size > 10_000) lastMailAt.clear();

  const origin = appLinkOrigin();
  if (!origin) {
    logger.error('Vahvistuslinkkiä ei lähetetty: APP_URL tai FRONTEND_URL puuttuu');
    return;
  }
  const taken = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1 AND id <> $2', [email, userId]);
  // Odottava rivi luodaan aina, jotta profiili näyttää saman tilan. Varatun osoitteen tunnistetta
  // ei lähetetä kenellekään, joten sitä ei voi koskaan vahvistaa.
  const token = crypto.randomBytes(32).toString('hex');
  await pool.query('DELETE FROM email_verifications WHERE user_id = $1', [userId]);
  await pool.query(
    'INSERT INTO email_verifications (user_id, email, token_hash, expires_at) VALUES ($1, $2, $3, $4)',
    [userId, email, hashToken(token), new Date(now + VERIFY_TTL_MS)]
  );

  if (taken.rows.length > 0) {
    send(
      email,
      'BOWL — sähköpostiosoitettasi yritettiin lisätä',
      `Hei!\n\nJoku yritti lisätä tämän osoitteen BOWL-tunnukseen ${username}. Osoite on jo liitetty tunnukseesi, eikä sitä siirretty.\n\nJos unohdit salasanasi, voit pyytää palautuslinkin kirjautumissivulta. Muuten voit jättää tämän viestin huomiotta.`
    );
    return;
  }
  send(
    email,
    'BOWL — vahvista sähköpostiosoitteesi',
    `Hei ${username}!\n\nVahvista sähköpostiosoitteesi tästä linkistä (voimassa vuorokauden):\n${origin}/vahvista?token=${token}\n\nOsoite otetaan käyttöön salasanan palautusta varten vasta, kun avaat linkin. Jos et lisännyt osoitetta, voit jättää tämän viestin huomiotta.`
  );
}

// Peruu odottavan vahvistuksen (esim. kun käyttäjä poistaa sähköpostin profiilista)
export async function cancelEmailVerification(userId: number): Promise<void> {
  await pool.query('DELETE FROM email_verifications WHERE user_id = $1', [userId]);
}

export type VerifyResult = { ok: true; email: string; userId: number } | { ok: false; reason: 'invalid' | 'taken' };

// Tunniste poistetaan samalla kyselyllä, jolla se tarkistetaan: linkki toimii vain kerran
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
    // Joku toinen ehti vahvistaa saman osoitteen ensin (tietokannan yksikäsitteisyysehto)
    if (isUniqueViolation(err)) return { ok: false, reason: 'taken' };
    throw err;
  }
  await cancelEmailVerification(row.user_id);
  return { ok: true, email: row.email, userId: row.user_id };
}

// Vanhentuneet, vahvistamatta jääneet osoitteet poistetaan (tietosuoja: ei säilytetä turhaan)
export async function purgeExpiredVerifications(): Promise<void> {
  await pool.query('DELETE FROM email_verifications WHERE expires_at < now()');
}

// Testit nollaavat viestirajan testien välillä
export function clearEmailCooldowns() {
  lastMailAt.clear();
}
