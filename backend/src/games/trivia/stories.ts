import { pool } from '../../db/pool';
import type { RivalStory, Story } from '../../../../shared/trivia';

// What the host remembers of the earlier shows of the players: who has beaten whom, and who is here for the first time.
// Only games that the players have played together are told, because everyone in the room sees it.

export interface PastGame {
  solo: boolean;
  // The placement and the points of the players who are here now
  players: ReadonlyMap<number, { placement: number; score: number }>;
}

// Enough for a story, also when the players play every day
const ROWS = 600;

// From the newest to the oldest
export async function loadPast(userIds: number[]): Promise<PastGame[]> {
  const result = await pool.query(
    `SELECT g.id, g.solo, p.user_id, p.placement, p.score
       FROM trivia_game_players p JOIN trivia_games g ON g.id = p.game_id
      WHERE p.user_id = ANY($1::int[]) ORDER BY g.id DESC LIMIT $2`,
    [userIds, ROWS]
  );
  const games = new Map<number, { solo: boolean; players: Map<number, { placement: number; score: number }> }>();
  for (const r of result.rows) {
    const game = games.get(r.id) ?? { solo: r.solo, players: new Map() };
    game.players.set(r.user_id, { placement: r.placement, score: r.score });
    games.set(r.id, game);
  }
  return [...games.values()];
}

// A win over somebody once or twice is only luck
const STREAK = 3;
const EVEN_WINS = 2;
const CLOSE_POINTS = 15;

interface Pair { winnerId: number; loserId: number; games: number; streak: number; close: number | null; even: number | null }

// The games of two players against each other
function pairOf(past: readonly PastGame[], a: number, b: number): Pair | null {
  const games = past.flatMap(g => {
    const [x, y] = [g.players.get(a), g.players.get(b)];
    return !g.solo && x && y ? [{ winner: x.placement === y.placement ? null : x.placement < y.placement ? a : b, points: Math.abs(x.score - y.score) }] : [];
  });
  const latest = games[0];
  if (!latest) return null;
  const { winner } = latest;
  const other = games.findIndex(g => g.winner !== winner);
  const wins = (id: number) => games.filter(g => g.winner === id).length;
  return {
    winnerId: winner ?? a, loserId: winner === b ? a : b, games: games.length,
    streak: winner === null ? 0 : other === -1 ? games.length : other,
    close: winner !== null && latest.points > 0 && latest.points <= CLOSE_POINTS ? latest.points : null,
    even: wins(a) === wins(b) && wins(a) >= EVEN_WINS ? wins(a) : null,
  };
}

function pairsOf(past: readonly PastGame[], ids: readonly number[]): Pair[] {
  return ids.flatMap((a, i) => ids.slice(i + 1).flatMap(b => pairOf(past, a, b) ?? []));
}

// The best story of the start of a show. told = the stories that this room has heard already.
export function openingStory(past: readonly PastGame[], ids: readonly number[], told: ReadonlySet<string> = new Set()): Story | null {
  const pairs = pairsOf(past, ids).sort((a, b) => b.streak - a.streak);
  const newcomers = ids.filter(id => !past.some(g => g.players.has(id)));
  const stories: Story[] = [
    ...pairs.filter(p => p.streak >= STREAK).map(({ winnerId, loserId, streak }): Story => ({ kind: 'streak', winnerId, loserId, count: streak })),
    // Everybody is new in the first show of a group, so there is nothing to tell
    ...(newcomers.length === 1 && ids.length > 1 ? [{ kind: 'new', userId: newcomers[0]! } as const] : []),
    ...pairs.filter(p => p.close !== null).map(({ winnerId, loserId, close }): Story => ({ kind: 'close', winnerId, loserId, points: close! })),
    ...pairs.filter(p => p.even !== null).map(({ winnerId, loserId, even }): Story => ({ kind: 'even', winnerId, loserId, count: even! })),
  ];
  return stories.find(s => !told.has(storyKey(s))) ?? null;
}

// The same thing is not told twice in one evening, although the numbers change
export const storyKey = (s: Story) => (s.kind === 'new' ? `new ${s.userId}` : `${s.kind} ${s.winnerId} ${s.loserId}`);

// What the win means after the earlier games. past does not have this game yet.
export function closingStory(past: readonly PastGame[], winnerId: number, loserIds: readonly number[]): RivalStory | null {
  const pairs = loserIds.flatMap(id => pairOf(past, winnerId, id) ?? []);
  const beaten = pairs.filter(p => p.winnerId !== winnerId && p.streak >= STREAK).sort((a, b) => b.streak - a.streak)[0];
  if (beaten) return { kind: 'revenge', winnerId, loserId: beaten.winnerId, count: beaten.streak };
  const again = pairs.filter(p => p.winnerId === winnerId && p.streak + 1 >= STREAK).sort((a, b) => b.streak - a.streak)[0];
  return again ? { kind: 'streak', winnerId, loserId: again.loserId, count: again.streak + 1 } : null;
}
