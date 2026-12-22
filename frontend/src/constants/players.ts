// A colour for each player, so that players with the same first letter can be told apart
const PLAYER_COLORS = ['#7DD3FC', '#F9A8D4', '#FDBA74', '#A7F3D0', '#C4B5FD', '#FDE68A', '#FCA5A5', '#99F6E4'];

export function playerColor(userId: number): string {
  const index = Math.abs(userId * 7 + (userId < 0 ? 3 : 0)) % PLAYER_COLORS.length;
  return PLAYER_COLORS[index]!;
}

// The colour of a player everywhere in the app: the one they chose, or the one given by their id
export function colorOf(player: { userId: number; avatarColor?: string | null }): string {
  return player.avatarColor || playerColor(player.userId);
}

export function initial(username: string): string {
  return username.charAt(0).toUpperCase();
}

// A short vibration on a phone (not every browser supports it, e.g. iPhone; then nothing happens)
export function haptic(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // not supported
  }
}
