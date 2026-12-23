// An invite reaches the phone of the friend, so there is a pause between them. It is shorter for another room: the player
// changed their mind about the game, and the friend must get the right address.
export const SAME_ROOM_PAUSE_MS = 15_000;
export const OTHER_ROOM_PAUSE_MS = 3_000;
// Cleaned only when there are many: usually there are a few
const CLEAN_ABOVE = 1_000;

const lastInvite = new Map<string, { roomCode: string; at: number }>();
export const rememberedInvites = () => lastInvite.size;

export function allowInvite(from: number, to: number, roomCode: string): boolean {
  const key = `${from}:${to}`;
  const now = Date.now();
  const last = lastInvite.get(key);
  if (last && last.at > now - (last.roomCode === roomCode ? SAME_ROOM_PAUSE_MS : OTHER_ROOM_PAUSE_MS)) return false;
  if (lastInvite.size >= CLEAN_ABOVE) {
    for (const [k, invite] of lastInvite) if (invite.at <= now - SAME_ROOM_PAUSE_MS) lastInvite.delete(k);
  }
  lastInvite.set(key, { roomCode, at: now });
  return true;
}
