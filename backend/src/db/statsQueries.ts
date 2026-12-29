import { pool } from './pool';

export type StatsRange = 'all' | 'last5' | 'last20' | '30d';

export function parseRange(value: unknown): StatsRange {
  return value === 'last5' || value === 'last20' || value === '30d' ? value : 'all';
}

// The user's finished games. A game without a winner was won by a bot or by somebody who has deleted the account, or
// nobody won it. A game is a bot game if it had no other real players.
const USER_GAMES = `
  SELECT g.id, g.mode, g.created_at, g.wins_required, gp.wins, w.username AS winner,
         g.winner_user_id IS NOT DISTINCT FROM $1 AS won,
         NOT EXISTS (SELECT 1 FROM game_players o WHERE o.game_id = g.id AND o.user_id <> $1) AS vs_bots
    FROM game_players gp
    JOIN games g ON g.id = gp.game_id
    LEFT JOIN users w ON w.id = g.winner_user_id
   WHERE gp.user_id = $1 AND g.status = 'finished'`;

// The range limits the games: the last N games or the last 30 days
function rangedGames(range: StatsRange) {
  if (range === 'last5') return `SELECT * FROM (${USER_GAMES}) ug ORDER BY id DESC LIMIT 5`;
  if (range === 'last20') return `SELECT * FROM (${USER_GAMES}) ug ORDER BY id DESC LIMIT 20`;
  if (range === '30d') return `SELECT * FROM (${USER_GAMES}) ug WHERE created_at > now() - interval '30 days'`;
  return USER_GAMES;
}

export async function getUserStats(userId: number, range: StatsRange, { includeOpponents }: { includeOpponents: boolean }) {
  const games = rangedGames(range);

  const summary = await pool.query(
    `SELECT mode, vs_bots, COUNT(*)::int AS games, COUNT(*) FILTER (WHERE won)::int AS wins,
            COALESCE(SUM(wins), 0)::int AS round_wins
       FROM (${games}) mg GROUP BY mode, vs_bots`,
    [userId]
  );

  // The full history comes ready-made from the stats table (it also covers the time before round outcomes
  // were stored). Limited ranges are counted from the picks in each round.
  const symbols = range === 'all'
    ? await pool.query(
      `SELECT mode, vs_bots, symbol, SUM(count)::int AS count, SUM(wins)::int AS wins,
              SUM(losses)::int AS losses, SUM(draws)::int AS draws,
              (SUM(wins) + SUM(losses) + SUM(draws))::int AS decided
         FROM stats WHERE user_id = $1 GROUP BY mode, vs_bots, symbol`,
      [userId]
    )
    : await pool.query(
      `SELECT mg.mode, mg.vs_bots, rp.symbol, COUNT(*)::int AS count,
              COUNT(*) FILTER (WHERE rp.outcome = 'win')::int AS wins,
              COUNT(*) FILTER (WHERE rp.outcome = 'loss')::int AS losses,
              COUNT(*) FILTER (WHERE rp.outcome = 'draw')::int AS draws,
              COUNT(rp.outcome)::int AS decided
         FROM (${games}) mg
         JOIN rounds r ON r.game_id = mg.id
         JOIN round_picks rp ON rp.round_id = r.id AND rp.user_id = $1 AND NOT rp.is_bot_pick
        GROUP BY mg.mode, mg.vs_bots, rp.symbol`,
      [userId]
    );

  const recent = await pool.query(`SELECT * FROM (${games}) mg ORDER BY id DESC LIMIT 5`, [userId]);

  const opponents = includeOpponents
    ? (await pool.query(
      `SELECT mg.mode, u.username, COUNT(*)::int AS games, COUNT(*) FILTER (WHERE mg.won)::int AS wins
         FROM (${games}) mg
         JOIN game_players o ON o.game_id = mg.id AND o.user_id <> $1
         JOIN users u ON u.id = o.user_id
        GROUP BY mg.mode, u.username`,
      [userId]
    )).rows
    : [];

  const cups = await pool.query(
    `SELECT COUNT(*)::int AS cups, COUNT(*) FILTER (WHERE placement = 1)::int AS won,
            COALESCE(SUM(guesses), 0)::int AS guesses, COALESCE(SUM(guesses_right), 0)::int AS guesses_right
       FROM (SELECT p.* FROM knockout_game_players p JOIN knockout_games g ON g.id = p.game_id
              WHERE p.user_id = $1 ${{ all: '', last5: 'ORDER BY g.id DESC LIMIT 5', last20: 'ORDER BY g.id DESC LIMIT 20', '30d': "AND g.created_at > now() - interval '30 days'" }[range]}) kp`,
    [userId]
  );
  const { cups: played, won, guesses, guesses_right: right } = cups.rows[0] ?? { cups: 0, won: 0, guesses: 0, guesses_right: 0 };

  return {
    range,
    knockout: { cups: played, won, guesses, right },
    games: summary.rows.map(r => ({ mode: r.mode, vsBots: r.vs_bots, games: r.games, wins: r.wins, roundWins: r.round_wins })),
    symbols: symbols.rows.map(r => ({
      mode: r.mode, vsBots: r.vs_bots, symbol: r.symbol, count: r.count, wins: r.wins, losses: r.losses, draws: r.draws,
      // Rounds whose outcome is known (old rounds do not have it in limited ranges)
      decided: r.decided,
    })),
    recent: recent.rows.map(r => ({
      id: r.id, playedAt: r.created_at, mode: r.mode, winsRequired: r.wins_required,
      myWins: r.wins, won: !!r.won, winner: r.winner, vsBots: r.vs_bots,
    })),
    opponents,
  };
}

// Head-to-head: finished games together and how many each of the two won
export async function getHeadToHead(meId: number, otherId: number) {
  const result = await pool.query(
    `SELECT COUNT(*)::int AS games,
            COUNT(*) FILTER (WHERE g.winner_user_id = $1)::int AS my_wins,
            COUNT(*) FILTER (WHERE g.winner_user_id = $2)::int AS their_wins
       FROM games g
       JOIN game_players me ON me.game_id = g.id AND me.user_id = $1
       JOIN game_players them ON them.game_id = g.id AND them.user_id = $2
      WHERE g.status = 'finished'`,
    [meId, otherId]
  );
  const row = result.rows[0];
  return { games: row.games, myWins: row.my_wins, theirWins: row.their_wins };
}

// ---------- Flag quiz ----------

// The user's flag quiz games in the given range
function flagGames(range: StatsRange) {
  const base = `
    SELECT g.id, g.level, g.question_count, g.solo, g.created_at, fp.score, fp.correct, fp.half, fp.answer_ms, fp.placement,
           (SELECT COUNT(*) FROM flag_game_players o WHERE o.game_id = g.id) AS players
      FROM flag_game_players fp
      JOIN flag_games g ON g.id = fp.game_id
     WHERE fp.user_id = $1`;
  if (range === 'last5') return `SELECT * FROM (${base}) fg ORDER BY id DESC LIMIT 5`;
  if (range === 'last20') return `SELECT * FROM (${base}) fg ORDER BY id DESC LIMIT 20`;
  if (range === '30d') return `SELECT * FROM (${base}) fg WHERE created_at > now() - interval '30 days'`;
  return base;
}

// By level: games, multiplayer wins, share of correct answers, average answer time and solo records
export async function getFlagStats(userId: number, range: StatsRange) {
  const result = await pool.query(
    `SELECT level,
            COUNT(*)::int AS games,
            COUNT(*) FILTER (WHERE NOT solo AND players > 1)::int AS multi_games,
            COUNT(*) FILTER (WHERE NOT solo AND players > 1 AND placement = 1)::int AS wins,
            COALESCE(SUM(correct), 0)::int AS correct,
            COALESCE(SUM(half), 0)::int AS half,
            COALESCE(SUM(question_count), 0)::int AS questions,
            COALESCE(SUM(answer_ms), 0)::bigint AS answer_ms,
            MAX(score) FILTER (WHERE solo)::int AS best_solo
       FROM (${flagGames(range)}) fg
      GROUP BY level`,
    [userId]
  );
  return result.rows.map(r => ({
    level: r.level,
    games: r.games,
    multiGames: r.multi_games,
    wins: r.wins,
    correct: r.correct,
    half: r.half,
    questions: r.questions,
    // Average time to a correct answer in milliseconds
    avgAnswerMs: r.correct > 0 ? Math.round(Number(r.answer_ms) / r.correct) : null,
    bestSolo: r.best_solo,
  }));
}

// ---------- Trivia ----------

// The games of the show apart, and in both the games with friends in one row and solo games by length. In Ten Bowls the
// questions are the bowls that the player opened. The number of questions in a game with friends depends on the
// number of players, so those are not divided by length.
export async function getTriviaStats(userId: number, range: StatsRange) {
  const limit = { all: '', last5: 'ORDER BY g.id DESC LIMIT 5', last20: 'ORDER BY g.id DESC LIMIT 20', '30d': "AND g.created_at > now() - interval '30 days'" }[range];
  const result = await pool.query(
    `SELECT game, CASE WHEN solo THEN question_count END AS solo_count,
            COUNT(*)::int AS games,
            COUNT(*) FILTER (WHERE NOT solo AND players > 1 AND placement = 1)::int AS wins,
            SUM(correct)::int AS correct,
            SUM(CASE WHEN game = 'ten' THEN answered ELSE question_count END)::int AS questions,
            SUM(answered)::int AS answered,
            SUM(answer_ms)::bigint AS answer_ms,
            MAX(score)::int AS best
       FROM (SELECT g.id, g.game, g.solo, g.question_count, p.score, p.correct, p.answered, p.answer_ms, p.placement,
                    (SELECT COUNT(*) FROM trivia_game_players o WHERE o.game_id = g.id) AS players
               FROM trivia_game_players p JOIN trivia_games g ON g.id = p.game_id
              WHERE p.user_id = $1 ${limit}) tg
      GROUP BY game, solo_count`,
    [userId]
  );
  return result.rows.map(r => ({
    game: r.game, soloCount: r.solo_count, games: r.games, wins: r.wins, correct: r.correct, questions: r.questions,
    answered: r.answered, answerMs: Number(r.answer_ms), best: r.best,
  }));
}

// ---------- The card games ----------

// All games together, and the ones with friends apart: a win against bots is not the same. sums has the other numbers that are
// added up, by the name they get and the column they are in.
async function getCardStats<Sum extends string>(game: 'last_card' | 'fifty_two' | 'holdem', sums: Record<Sum, string>, userId: number, range: StatsRange, most?: NoInfer<Sum>) {
  const limit = { all: '', last5: 'ORDER BY g.id DESC LIMIT 5', last20: 'ORDER BY g.id DESC LIMIT 20', '30d': "AND g.created_at > now() - interval '30 days'" }[range];
  const columns = Object.entries<string>(sums);
  const result = await pool.query(
    `SELECT COUNT(*)::int AS games, COUNT(*) FILTER (WHERE placement = 1)::int AS wins,
            COUNT(*) FILTER (WHERE people > 1)::int AS "friendGames", COUNT(*) FILTER (WHERE people > 1 AND placement = 1)::int AS "friendWins",
            ${columns.map(([name]) => `COALESCE(${name === most ? 'MAX' : 'SUM'}("${name}"), 0)::int AS "${name}"`).join(', ')}
       FROM (SELECT p.placement, ${columns.map(([name, column]) => `${column} AS "${name}"`).join(', ')},
                    (SELECT COUNT(*) FROM ${game}_game_players o WHERE o.game_id = g.id) AS people
               FROM ${game}_game_players p JOIN ${game}_games g ON g.id = p.game_id
              WHERE p.user_id = $1 ${limit}) played`,
    [userId]
  );
  const nothing = Object.fromEntries(columns.map(([name]) => [name, 0])) as Record<Sum, number>;
  return { games: 0, wins: 0, friendGames: 0, friendWins: 0, ...nothing, ...(result.rows[0] as object | undefined) };
}
export const getLastCardStats = (userId: number, range: StatsRange) => getCardStats('last_card', { rounds: 'g.rounds', roundsWon: 'p.rounds_won' }, userId, range);
export const getFiftyTwoStats = (userId: number, range: StatsRange) =>
  getCardStats('fifty_two', { deals: 'g.deals', points: 'p.points', handsWon: 'p.hands_won', tricksWon: 'p.tricks_won' }, userId, range);
export const getHoldemStats = (userId: number, range: StatsRange) =>
  getCardStats('holdem', { hands: 'g.hands', potsWon: 'p.pots_won', biggestPot: 'p.biggest_pot' }, userId, range, 'biggestPot');

// ---------- The quizzes and the card games head to head ----------

// Multiplayer games together, and which of the two placed better
export async function getPlacedHeadToHead(game: 'flag' | 'trivia' | 'last_card' | 'fifty_two' | 'holdem', meId: number, otherId: number) {
  const result = await pool.query(
    `SELECT COUNT(*)::int AS games,
            COUNT(*) FILTER (WHERE me.placement < them.placement)::int AS my_wins,
            COUNT(*) FILTER (WHERE them.placement < me.placement)::int AS their_wins
       FROM ${game}_game_players me
       JOIN ${game}_game_players them ON them.game_id = me.game_id AND them.user_id = $2
      WHERE me.user_id = $1`,
    [meId, otherId]
  );
  const row = result.rows[0];
  return { games: row.games, myWins: row.my_wins, theirWins: row.their_wins };
}
