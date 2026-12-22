import jwt from 'jsonwebtoken';
import { pool } from '../db/pool';

// Login tokens (JWT). Every login is a row in the sessions table, and its token carries the number of the row (sid): when
// the player logs out, the row is deleted and all tokens of that login stop working. The frontend exchanges a token that
// is over a day old for a new one (POST /api/auth/refresh), so an active player stays logged in.
//
// All logins of a user end together when the password is changed or reset: the token also carries a version number (tv)
// that must match the user's token_version column. A deleted user's token is not valid, because the user is not found.

// The algorithm is fixed: otherwise a forged token could try to change it (e.g. to "none")
const ALGORITHM = 'HS256';
const DAY = 24 * 60 * 60;
// A login with a password: a token that has been unused for a week expires, and the login can be renewed for 30 days at
// most. A stolen token therefore does not work for ever, even if the thief keeps renewing it.
export const TOKEN_TTL_S = 7 * DAY;
export const MAX_LOGIN_S = 30 * DAY;
// A guest has no password to log in with again, so an expired token would mean a lost account. The login lasts as long
// as an unused guest account is kept.
export const GUEST_TTL_S = 90 * DAY;
// What was read from the database is kept in memory for a moment, so that not every request queries it. Revoking updates
// the memory at once, so the delay only matters if the database is edited by hand.
const CACHE_MS = 60 * 1000;

export interface TokenUser {
  id: number;
  username: string;
  token_version: number;
  isGuest: boolean;
}

export interface TokenClaims {
  userId: number;
  username: string;
  // null = a token from the time before the sessions table
  sessionId: number | null;
}

const versionCache = new Map<number, { version: number | null; until: number }>();
const sessionCache = new Map<number, { userId: number | null; until: number }>();
// sessionId = only this login has ended; without it all logins of the user
type RevokeListener = (userId: number, sessionId?: number) => void;
const revokeListeners: RevokeListener[] = [];

const nowS = () => Math.floor(Date.now() / 1000);

// When a token that is made now expires, in seconds
function expiry(user: TokenUser, startedAtS: number): number {
  if (user.isGuest) return nowS() + GUEST_TTL_S;
  return Math.min(nowS() + TOKEN_TTL_S, startedAtS + MAX_LOGIN_S);
}

function signToken(user: TokenUser, sessionId: number, expiresAtS: number): string {
  return jwt.sign(
    { userId: user.id, username: user.username, tv: user.token_version, sid: sessionId, exp: expiresAtS },
    process.env.JWT_SECRET!,
    { algorithm: ALGORITHM }
  );
}

// A new login. Returns its first token. Logging in and renewing also tell that the account is in use (auth/guests.ts).
export async function startSession(user: TokenUser): Promise<string> {
  const expiresAtS = expiry(user, nowS());
  const result = await pool.query(
    `WITH seen AS (UPDATE users SET last_active_at = now() WHERE id = $1)
     INSERT INTO sessions (user_id, expires_at) VALUES ($1, $2) RETURNING id`,
    [user.id, new Date(expiresAtS * 1000)]
  );
  return signToken(user, result.rows[0].id, expiresAtS);
}

// A fresh token for a login that goes on (renewal, or a changed username). null = the login has ended.
export async function renewSession(user: TokenUser, sessionId: number | null): Promise<string | null> {
  if (sessionId === null) return startSession(user);
  const found = await pool.query('SELECT started_at FROM sessions WHERE id = $1 AND user_id = $2', [sessionId, user.id]);
  if (!found.rows[0]) return null;
  const expiresAtS = expiry(user, Math.floor(new Date(found.rows[0].started_at).getTime() / 1000));
  if (expiresAtS <= nowS()) return null;
  await pool.query(
    `WITH seen AS (UPDATE users SET last_active_at = now() WHERE id = $1)
     UPDATE sessions SET expires_at = $2 WHERE id = $3`,
    [user.id, new Date(expiresAtS * 1000), sessionId]
  );
  return signToken(user, sessionId, expiresAtS);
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

async function isLoggedIn(sessionId: number, userId: number): Promise<boolean> {
  const cached = sessionCache.get(sessionId);
  if (cached && cached.until > Date.now()) return cached.userId === userId;
  const result = await pool.query('SELECT user_id FROM sessions WHERE id = $1', [sessionId]);
  const owner = result.rows[0] ? Number(result.rows[0].user_id) : null;
  sessionCache.set(sessionId, { userId: owner, until: Date.now() + CACHE_MS });
  if (sessionCache.size > 10_000) sessionCache.clear();
  return owner === userId;
}

// Returns the token's data, or null if the token is forged, expired or revoked. A database error is thrown
// onwards (a 500 response, not a logout).
export async function verifyToken(token: unknown): Promise<TokenClaims | null> {
  if (typeof token !== 'string' || token.length > 2000) return null;
  let payload: unknown;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET!, { algorithms: [ALGORITHM] });
  } catch {
    return null;
  }
  const claims = payload as { userId?: unknown; username?: unknown; tv?: unknown; sid?: unknown };
  if (!Number.isInteger(claims.userId) || typeof claims.username !== 'string') return null;
  const userId = claims.userId as number;
  // Tokens issued before versioning have no version: they count as version 0
  const tokenVersion = Number.isInteger(claims.tv) ? claims.tv as number : 0;
  const sessionId = Number.isInteger(claims.sid) ? claims.sid as number : null;
  const [version, loggedIn] = await Promise.all([
    currentVersion(userId),
    sessionId === null || isLoggedIn(sessionId, userId),
  ]);
  if (version === null || version !== tokenVersion || !loggedIn) return null;
  return { userId, username: claims.username, sessionId };
}

// Logging out: this login ends, and its real-time connections are closed. The user's other devices stay logged in.
export async function endSession(userId: number, sessionId: number): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE id = $1 AND user_id = $2', [sessionId, userId]);
  sessionCache.set(sessionId, { userId: null, until: Date.now() + CACHE_MS });
  for (const listener of revokeListeners) listener(userId, sessionId);
}

// Ends all logins of the user and closes their real-time connections. Returns the new version, which is needed to start
// a new login on the current device.
export async function revokeTokens(userId: number): Promise<number> {
  const result = await pool.query(
    'UPDATE users SET token_version = token_version + 1 WHERE id = $1 RETURNING token_version',
    [userId]
  );
  const version = result.rows[0] ? Number(result.rows[0].token_version) : null;
  versionCache.set(userId, { version, until: Date.now() + CACHE_MS });
  for (const listener of revokeListeners) listener(userId);
  // The version number already stopped the tokens; the rows are only cleaned up
  await pool.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  return version ?? 0;
}

// Deleted user: tokens are rejected and connections closed at once
export function forgetUser(userId: number) {
  versionCache.set(userId, { version: null, until: Date.now() + CACHE_MS });
  for (const listener of revokeListeners) listener(userId);
}

// The real-time server registers the function that closes connections here (no circular dependency with the
// routes)
export function onTokensRevoked(listener: RevokeListener) {
  revokeListeners.push(listener);
}

// Logins whose newest token has expired
export async function purgeExpiredSessions(): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE expires_at < now()');
}

// Tests change the contents of the "database" between test cases
export function clearTokenCache() {
  versionCache.clear();
  sessionCache.clear();
}
