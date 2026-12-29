import { pool } from '../db/pool';
import { logger } from '../utils/logger';

// Anonymous usage totals: one number per day and metric, nothing about who played. They answer three questions:
// which game is played, with whom, and how many games are played to the end.

// friends = at least two people, bots = one person against bots, solo = alone, practice = repeating missed flags, or
// playing against the bowl that learns
export type KpslPlayKind = 'friends' | 'bots' | 'practice';
export type FlagPlayKind = 'friends' | 'solo' | 'practice';
export type TriviaPlayKind = 'friends' | 'solo';
export type ShuffleboardPlayKind = 'friends' | 'solo';
export type KnockoutPlayKind = 'friends' | 'bots';
export type CardPlayKind = 'friends' | 'bots';

export type UsageMetric =
  | `kpsl_${'started' | 'finished'}_${KpslPlayKind}`
  | `flags_${'started' | 'finished'}_${FlagPlayKind}`
  | `trivia_${'started' | 'finished'}_${TriviaPlayKind}`
  | `shuffleboard_${'started' | 'finished'}_${ShuffleboardPlayKind}`
  | `knockout_${'started' | 'finished'}_${KnockoutPlayKind}`
  | `lastcard_${'started' | 'finished'}_${CardPlayKind}`
  | `fiftytwo_${'started' | 'finished'}_${CardPlayKind}`
  | `holdem_${'started' | 'finished'}_${CardPlayKind}`
  | `daily_${'started' | 'finished'}_solo`
  | 'account_guest'
  | 'account_registered';

// Days follow Finnish time, so an evening's games land on the same day. A failed count is only logged:
// statistics must never get in the way of a game.
export function countUsage(metric: UsageMetric): void {
  pool.query(
    `INSERT INTO usage_daily (day, metric, count) VALUES ((now() AT TIME ZONE 'Europe/Helsinki')::date, $1, 1)
     ON CONFLICT (day, metric) DO UPDATE SET count = usage_daily.count + 1`,
    [metric]
  ).catch(err => logger.error({ err, metric }, 'updating the usage counter failed'));
}
