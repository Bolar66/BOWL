import jwt from 'jsonwebtoken';
import { pool } from '../db/pool';

// Kirjautumistunnisteet (JWT). Tunniste kelpaa 7 päivää, ja frontend vaihtaa sen uuteen
// (POST /api/auth/refresh), kun se on yli vuorokauden vanha: aktiivinen käyttäjä pysyy kirjautuneena,
// mutta viikon käyttämättä ollut tai vuotanut tunniste vanhenee. Tunnisteen voi myös mitätöidä:
// tunnisteessa on versionumero (tv), jonka pitää vastata käyttäjän token_version-saraketta.
// Salasanan vaihto tai palautus kasvattaa versiota, jolloin kaikki vanhat tunnisteet lakkaavat
// toimimasta heti. Poistetun käyttäjän tunniste ei kelpaa, koska käyttäjää ei enää löydy.

// Algoritmi lukitaan: muuten väärennetty tunniste voisi yrittää vaihtaa algoritmin (esim. "none")
const ALGORITHM = 'HS256';
const TOKEN_TTL = '7d';
// Versio pidetään hetken muistissa, ettei jokainen pyyntö kysy tietokannalta. Mitätöinti päivittää
// välimuistin heti, joten viive koskee vain tilannetta, jossa tietokantaa muutetaan suoraan.
const CACHE_MS = 60 * 1000;

export interface TokenUser {
  id: number;
  username: string;
  token_version: number;
}

export interface TokenClaims {
  userId: number;
  username: string;
}

const versionCache = new Map<number, { version: number | null; until: number }>();
const revokeListeners: ((userId: number) => void)[] = [];

export function signToken(user: TokenUser): string {
  return jwt.sign(
    { userId: user.id, username: user.username, tv: user.token_version },
    process.env.JWT_SECRET!,
    { algorithm: ALGORITHM, expiresIn: TOKEN_TTL }
  );
}

async function currentVersion(userId: number): Promise<number | null> {
  const cached = versionCache.get(userId);
  if (cached && cached.until > Date.now()) return cached.version;
  const result = await pool.query('SELECT token_version FROM users WHERE id = $1', [userId]);
  const version = result.rows[0] ? Number(result.rows[0].token_version) : null;
  versionCache.set(userId, { version, until: Date.now() + CACHE_MS });
  if (versionCache.size > 10_000) versionCache.clear();
  return version;
}

// Palauttaa tunnisteen tiedot, tai null jos tunniste on väärennetty, vanhentunut tai mitätöity.
// Tietokantavirhe heitetään eteenpäin (vastaus 500, ei uloskirjautumista).
export async function verifyToken(token: unknown): Promise<TokenClaims | null> {
  if (typeof token !== 'string' || token.length > 2000) return null;
  let payload: unknown;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET!, { algorithms: [ALGORITHM] });
  } catch {
    return null;
  }
  const claims = payload as { userId?: unknown; username?: unknown; tv?: unknown };
  if (!Number.isInteger(claims.userId) || typeof claims.username !== 'string') return null;
  // Ennen versiointia annetuissa tunnisteissa ei ole versiota: ne vastaavat versiota 0
  const tokenVersion = Number.isInteger(claims.tv) ? claims.tv as number : 0;
  const version = await currentVersion(claims.userId as number);
  if (version === null || version !== tokenVersion) return null;
  return { userId: claims.userId as number, username: claims.username };
}

// Mitätöi käyttäjän kaikki tunnisteet ja katkaisee hänen reaaliaikayhteytensä.
// Palauttaa uuden version, jolla voi allekirjoittaa tunnisteen nykyiselle laitteelle.
export async function revokeTokens(userId: number): Promise<number> {
  const result = await pool.query(
    'UPDATE users SET token_version = token_version + 1 WHERE id = $1 RETURNING token_version',
    [userId]
  );
  const version = result.rows[0] ? Number(result.rows[0].token_version) : null;
  versionCache.set(userId, { version, until: Date.now() + CACHE_MS });
  for (const listener of revokeListeners) listener(userId);
  return version ?? 0;
}

// Poistettu käyttäjä: tunnisteet hylätään heti ja yhteydet katkaistaan
export function forgetUser(userId: number) {
  versionCache.set(userId, { version: null, until: Date.now() + CACHE_MS });
  for (const listener of revokeListeners) listener(userId);
}

// Reaaliaikapalvelin rekisteröi tänne yhteyksien katkaisun (ei kehäriippuvuutta reitteihin)
export function onTokensRevoked(listener: (userId: number) => void) {
  revokeListeners.push(listener);
}

// Testit vaihtavat "tietokannan" sisältöä testien välillä
export function clearTokenVersionCache() {
  versionCache.clear();
}
