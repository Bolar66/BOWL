import jwt from 'jsonwebtoken';
import { pool } from '../db/pool';

// Login tokens (JWT). A token is valid for 7 days, and the frontend exchanges it for a new one (POST
// /api/auth/refresh) when it is over a day old: an active user stays logged in, but a token that has been
// unused for a week, or has leaked, expires. A token can also be revoked: it carries a version number (tv)
// that must match the user's token_version column. Changing or resetting the password raises the version, and
// all older tokens stop working at once. A deleted user's token is not valid, because the user is no longer
// found.

// The algorithm is fixed: otherwise a forged token could try to change it (e.g. to "none")
const ALGORITHM = 'HS256';
const TOKEN_TTL = '7d';
// The version is kept in memory for a moment, so that not every request queries the database. Revoking
// updates the cache at once, so the delay only matters if the database is edited by hand.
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
  const claims = payload as { userId?: unknown; username?: unknown; tv?: unknown };
  if (!Number.isInteger(claims.userId) || typeof claims.username !== 'string') return null;
  // Tokens issued before versioning have no version: they count as version 0
  const tokenVersion = Number.isInteger(claims.tv) ? claims.tv as number : 0;
  const version = await currentVersion(claims.userId as number);
  if (version === null || version !== tokenVersion) return null;
  return { userId: claims.userId as number, username: claims.username };
}

// Revokes all of the user's tokens and closes their real-time connections. Returns the new version, which can
// be used to sign a token for the current device.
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

// Deleted user: tokens are rejected and connections closed at once
export function forgetUser(userId: number) {
  versionCache.set(userId, { version: null, until: Date.now() + CACHE_MS });
  for (const listener of revokeListeners) listener(userId);
}

// The real-time server registers the function that closes connections here (no circular dependency with the
// routes)
export function onTokensRevoked(listener: (userId: number) => void) {
  revokeListeners.push(listener);
}

// Tests change the contents of the "database" between test cases
export function clearTokenVersionCache() {
  versionCache.clear();
}
