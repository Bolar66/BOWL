import { securityEvent } from '../security/events';

// Against guessing room codes (4 characters, about a million codes): a user may try only a limited number of
// different wrong codes in a time window. The limit is shared by the games and counted per user, so opening
// a new connection does not reset it. In memory, like the other limits.
//
// Only different codes are counted. A page that keeps trying the same code (a reload, a reconnect, waiting for
// a full room) is not guessing and never reaches the limit.
export const MAX_WRONG_CODES = 15;
export const JOIN_WINDOW_MS = 10 * 60 * 1000;
// The most common reasons first: a mistyped code, or the code of another game
export const roomNotFound = (game: string) =>
  `Room not found in ${game}. Check the code, and that your friend picked the same game. The room may also have closed already.`;
export const TOO_MANY_CODES_MESSAGE = 'Too many wrong room codes. Wait 10 minutes and try again.';

type Game = 'kpsl' | 'flags' | 'trivia' | 'shuffleboard' | 'knockout' | 'lastCard' | 'fiftyTwo' | 'holdem';

const attempts = new Map<number, { codes: Set<string>; resetAt: number; logged: boolean }>();

// Call before looking the room up. The code is counted at once and taken back if the join succeeds
// (clearJoinAttempt); otherwise many codes sent at the same time would all get an answer before the first
// one is counted. Returns false when the limit is full: the answer must then not tell whether the room exists.
export function allowJoinAttempt(userId: number, game: Game, roomCode: string): boolean {
  const now = Date.now();
  let entry = attempts.get(userId);
  if (!entry || entry.resetAt <= now) {
    if (attempts.size > 10_000) {
      for (const [id, e] of attempts) if (e.resetAt <= now) attempts.delete(id);
    }
    entry = { codes: new Set(), resetAt: now + JOIN_WINDOW_MS, logged: false };
    attempts.set(userId, entry);
  }
  const key = `${game}:${roomCode}`;
  if (entry.codes.has(key)) return true;
  if (entry.codes.size < MAX_WRONG_CODES) {
    entry.codes.add(key);
    return true;
  }
  if (!entry.logged) {
    entry.logged = true;
    securityEvent('rate_limited', { userId, details: { limit: 'room-code' } });
  }
  return false;
}

export function clearJoinAttempt(userId: number, game: Game, roomCode: string) {
  attempts.get(userId)?.codes.delete(`${game}:${roomCode}`);
}
