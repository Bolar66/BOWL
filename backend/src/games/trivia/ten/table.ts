import { worthOf, type OpenedBowl, type Seat, type TableMove } from '../../../../../shared/ten';
import { secureRandom, shuffle, type Random } from '../random';
import type { TenQuestion } from './questions';

// Ten Bowls: the rules of one table as pure functions. Nothing here knows about rooms, sockets or timers.

export interface Table {
  question: TenQuestion;
  options: string[];
  // In the order of the turns
  seats: Seat[];
  opened: OpenedBowl[];
  // Whose turn it is; null between the turns and at the end
  turnId: number | null;
  move: TableMove | null;
  over: boolean;
}

export function newTable(question: TenQuestion, order: readonly number[], random: Random = secureRandom): Table {
  return {
    question,
    options: shuffle([...question.right, ...question.wrong], random),
    seats: order.map(userId => ({ userId, points: 0, state: 'in' })),
    opened: [], turnId: null, move: null, over: false,
  };
}

// The starter changes from table to table, because the easiest answers go first. When there are more players than tables, the
// starters are farther apart: the last ones of an order have the fewest turns, and it should not be the same people every time.
export function orderAt(players: readonly number[], index: number, tables: number) {
  const step = Math.max(1, Math.round(players.length / tables));
  return players.map((_, i) => players[(i + index * step) % players.length]!);
}

export const isRight = ({ question, options }: Table, option: number) => question.right.includes(options[option]!);
export const solutionOf = (table: Table) => table.options.flatMap((_, i) => (isRight(table, i) ? [i] : []));
export const foundAt = ({ opened }: Table) => opened.filter(o => o.right).length;
export const nextWorth = (table: Table) => worthOf(foundAt(table));
const allFound = (table: Table) => foundAt(table) === table.question.right.length;

const playing = ({ seats, turnId }: Table) => seats.find(s => s.userId === turnId && s.state === 'in');

// The player whose turn it is opens a bowl. null = the bowl cannot be opened.
export function openBowl(table: Table, option: number): TableMove | null {
  const seat = playing(table);
  if (!seat || !Number.isInteger(option) || option < 0 || option >= table.options.length || table.opened.some(o => o.option === option)) return null;
  const right = isRight(table, option);
  const points = right ? nextWorth(table) : -seat.points;
  table.opened.push({ option, userId: seat.userId, right });
  seat.points += points;
  if (!right) seat.state = 'out';
  return finishMove(table, { kind: right ? 'right' : 'wrong', userId: seat.userId, option, points });
}

export function stopAt(table: Table, slow = false): TableMove | null {
  const seat = playing(table);
  if (!seat) return null;
  seat.state = 'safe';
  return finishMove(table, { kind: slow ? 'slow' : 'stop', userId: seat.userId, option: null, points: seat.points });
}

function finishMove(table: Table, move: TableMove) {
  table.move = move;
  // Everything has been found: whoever is still playing keeps the points
  if (allFound(table)) for (const s of table.seats) if (s.state === 'in') s.state = 'safe';
  table.over = !table.seats.some(s => s.state === 'in');
  return move;
}

// The turn goes to the next one who still plays. Those who are away stop with what they have, unless everyone is away for
// a moment. Returns false when nobody is left.
export function passTurn(table: Table, present: ReadonlySet<number>): boolean {
  const { seats } = table;
  const from = seats.findIndex(s => s.userId === (table.turnId ?? table.move?.userId));
  if (present.size > 0) for (const s of seats) if (s.state === 'in' && !present.has(s.userId)) s.state = 'safe';
  const next = seats.map((_, i) => seats[(from + 1 + i) % seats.length]!).find(s => s.state === 'in');
  table.turnId = next?.userId ?? null;
  table.over = !next;
  return !!next;
}
