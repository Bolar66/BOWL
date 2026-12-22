import { securityEvent } from '../security/events';

// Against making rooms without end: every room takes memory until it has been empty for a while. The limit is shared by
// the games and counted per user, so opening a new connection does not reset it. In memory, like the other limits.
export const MAX_NEW_ROOMS = 30;
export const CREATE_WINDOW_MS = 10 * 60 * 1000;
export const TOO_MANY_ROOMS_MESSAGE = 'Too many rooms in a short time. Wait a moment.';

const created = new Map<number, { count: number; resetAt: number }>();

// Call before a room is made. Returns false when the limit is full.
export function allowRoomCreation(userId: number): boolean {
  const now = Date.now();
  let entry = created.get(userId);
  if (!entry || entry.resetAt <= now) {
    if (created.size > 10_000) {
      for (const [id, e] of created) if (e.resetAt <= now) created.delete(id);
    }
    entry = { count: 0, resetAt: now + CREATE_WINDOW_MS };
    created.set(userId, entry);
  }
  entry.count += 1;
  // Written to the log once per time window
  if (entry.count === MAX_NEW_ROOMS + 1) securityEvent('rate_limited', { userId, details: { limit: 'room-create' } });
  return entry.count <= MAX_NEW_ROOMS;
}
