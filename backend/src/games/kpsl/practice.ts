import { randomInt, randomUUID } from 'crypto';
import { createPractice, packMoves, unpackMoves, type Hand, type Move, type Practice, type PracticeReply } from '../../../../shared/mind';
import { pool } from '../../db/pool';
import { countUsage } from '../../usage/counters';

// The practice game against the bowl, which learns how the player plays. The game is in memory, one for each player: the
// bowl has locked its hand before it hears the hand of the player, and the seal proves it.

interface Game { id: string; practice: Practice; last: PracticeReply | null; busy: boolean; usedAt: number }
const games = new Map<number, Game>();
const IDLE_MS = 30 * 60 * 1000;
const MOST_GAMES = 1000;

const random = () => randomInt(2 ** 32) / 2 ** 32;

export async function startPractice(userId: number): Promise<{ game: string; seal: string | null; best: { won: number; lost: number } | null }> {
  forgetOldGames();
  const game: Game = { id: randomUUID(), practice: await createPractice(random), last: null, busy: false, usedAt: Date.now() };
  games.delete(userId);
  games.set(userId, game);
  countUsage('kpsl_started_practice');
  return { game: game.id, seal: game.practice.seal, best: await bestPractice(userId) };
}

// Plays a hand. A hand that has been played already gets the same answer again: the first one may have been lost on the way.
// Null when there is no such game or round.
export async function playPractice(userId: number, id: string, round: number, hand: Hand): Promise<PracticeReply | null> {
  const game = games.get(userId);
  if (game?.id !== id) return null;
  game.usedAt = Date.now();
  if (game.last?.round === round) return game.last;
  if (game.busy || game.last?.end || round !== (game.last?.round ?? 0) + 1) return null;
  game.busy = true;
  try {
    game.last = await game.practice.play(hand);
  } finally {
    game.busy = false;
  }
  if (game.last.end) {
    countUsage('kpsl_finished_practice');
    await savePractice(userId, game.last.end, game.practice.moves);
  }
  return game.last;
}

// The oldest games go first if there are very many. A Map keeps them in the order in which they were started.
function forgetOldGames() {
  const now = Date.now();
  for (const [userId, game] of games) {
    if (now - game.usedAt > IDLE_MS || games.size >= MOST_GAMES) games.delete(userId);
  }
}
export const forgetPractice = () => games.clear();

// ---------- The database ----------

async function savePractice(userId: number, { won, lost }: { won: number; lost: number }, moves: readonly Move[]) {
  await pool.query(
    'INSERT INTO practice_games (user_id, won, lost, moves) SELECT id, $2, $3, $4 FROM users WHERE id = $1',
    [userId, won, lost, packMoves(moves)]
  );
}

// The best game is the one with the largest lead
async function bestPractice(userId: number) {
  const { rows } = await pool.query<{ won: number; lost: number }>(
    'SELECT won, lost FROM practice_games WHERE user_id = $1 ORDER BY won - lost DESC, won DESC LIMIT 1', [userId]
  );
  return rows[0] ?? null;
}

// The latest hands of a player, one list for each game, from the oldest to the newest: for telling how the player plays. The
// practice games have 30 hands each. Lizard–Spock has another circle of hands, so it is left out.
const PRACTICE_GAMES = 10;
const REAL_HANDS = 300;
export async function latestMoves(userId: number): Promise<Move[][]> {
  const [practice, real] = await Promise.all([
    pool.query<{ moves: string }>('SELECT moves FROM practice_games WHERE user_id = $1 ORDER BY id DESC LIMIT $2', [userId, PRACTICE_GAMES]),
    pool.query<{ game_id: number; symbol: Hand; outcome: Move['outcome'] }>(
      `SELECT r.game_id, p.symbol, p.outcome
         FROM round_picks p JOIN rounds r ON r.id = p.round_id JOIN games g ON g.id = r.game_id
        WHERE p.user_id = $1 AND g.mode = 'classic' AND NOT p.is_bot_pick AND p.outcome IS NOT NULL
        ORDER BY p.id DESC LIMIT $2`, [userId, REAL_HANDS]
    ),
  ]);
  const games = new Map<number, Move[]>();
  for (const { game_id, symbol, outcome } of real.rows.reverse()) {
    games.set(game_id, [...(games.get(game_id) ?? []), { hand: symbol, outcome }]);
  }
  return [...practice.rows.reverse().map(r => unpackMoves(r.moves)), ...games.values()];
}
