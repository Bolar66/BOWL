import { LIFT_MS, rulesOfTen, tableSteps, type TableMove } from '../../../../../shared/ten';
import { said } from '../../../../../shared/speech';
import { TOPICS } from '../../../../../shared/trivia';
import { logger } from '../../../utils/logger';
import { connectedPlayers } from '../../clock';
import { clock } from '../clock';
import { pickOne, secureRandom, type Random } from '../random';
import { markSeen } from '../records';
import { broadcastRoom, presentIds, roomEmit, type Room } from '../rooms';
import { least, type Seen } from '../rules';
import { explanationMs, readingMs, TIMING } from '../timing';
import { TEN_QUESTIONS, type TenQuestion } from './questions';
import { newTable, openBowl, orderAt, passTurn, solutionOf, stopAt, nextWorth } from './table';

// Ten Bowls: the course of a table. Question → a turn → what came out of the bowl → the next turn → … → the bowls that
// were left → the next table. The rules are in table.ts, and the start and the end of a game are those of the show (game.ts).

export const isTen = (room: Room) => room.settings.game === 'ten';
const present = (room: Room) => presentIds(room);
export const currentTable = (room: Room) => room.tables[room.index];

// There must be a right answer for everyone at the table: otherwise the last ones might never get a turn. Among those the
// most important thing is that the question is new, as in the show. After that the topics take turns.
export function drawTen(
  { used, seen, asked, players }: { used: ReadonlySet<string>; seen: ReadonlyMap<string, Seen>; asked: readonly TenQuestion[]; players: number }, random: Random = secureRandom, all = TEN_QUESTIONS,
): TenQuestion {
  const questions = all.filter(q => q.right.length >= players);
  const unused = questions.filter(q => !used.has(q.id));
  const times = (q: TenQuestion) => asked.filter(a => a.topic === q.topic).length;
  const known = (q: TenQuestion) => seen.get(q.id) ?? { players: 0, times: 0 };
  const newest = least(least(unused.length > 0 ? unused : questions, q => known(q).players), q => known(q).times);
  const fresh = least(newest, times);
  // Every topic is as likely, however many questions it has left
  const topic = pickOne(TOPICS.filter(t => fresh.some(q => q.topic === t)), random);
  return pickOne(fresh.filter(q => q.topic === topic), random);
}

// The table as the players see it. The answers of the bowls that are still closed are told only at the end.
export function publicTable(room: Room) {
  const table = currentTable(room);
  if (!table) return null;
  const { question: q, options, seats, opened, turnId, move, over } = table;
  return {
    index: room.index, total: room.settings.count, topic: q.topic, text: q.text, options, seats, opened, turnId, move,
    first: room.index === 0 && !room.tenTold,
    turn: room.turnCount,
    // How many of the ten are right, and what the next one is worth
    right: q.right.length,
    worth: nextWorth(table),
    timeMs: room.turnMs,
    remainingMs: Math.max(0, room.turnMs - (Date.now() - room.startedAt)),
    over: over && room.tableEnd ? { ...room.tableEnd, id: q.id, solution: solutionOf(table), fact: q.fact, sources: q.sources, elapsedMs: Date.now() - room.startedAt } : null,
  };
}

const tell = (room: Room, what: 'new' | 'move' | 'turn' | 'over') => roomEmit(room, 'tv:table', { what, table: publicTable(room) });

export function dealTable(room: Room) {
  const here = present(room);
  const question = drawTen({ used: room.used, seen: room.seen, asked: room.tables.map(t => t.question), players: here.size });
  room.used.add(question.id);
  markSeen(connectedPlayers(room).map(p => p.userId), question.id).catch(err => logger.error({ err }, 'saving a seen trivia question failed'));
  const order = orderAt(room.order, room.index, room.settings.count);
  const table = newTable(question, here.size > 0 ? order.filter(id => here.has(id)) : order);
  room.tables[room.index] = table;
  room.phase = 'ten';
  room.tableEnd = null;
  table.turnId = table.seats[0]!.userId;
  room.turnCount += 1;
  // The host reads the question before the clock of the first turn starts, and the first one has all ten answers to read
  const told = room.tenTold || room.index > 0 ? 0 : said(...rulesOfTen(room.order.length === 1)) * TIMING.readingPace;
  room.turnMs = TIMING.ten.first;
  room.startedAt = Date.now() + readingMs(question.text) + told;
  broadcastRoom(room);
  tell(room, 'new');
  room.tenTold = true;
  waitForMove(room);
}

function waitForMove(room: Room) {
  clock.schedule(room, 'turnRunsOut', room.startedAt + room.turnMs - Date.now() + TIMING.grace);
}

// The move is shown to everyone before the turn goes on
function played(room: Room, move: TableMove) {
  const table = currentTable(room)!;
  const player = room.players.get(move.userId);
  if (player && move.option !== null) {
    player.answered += 1;
    player.answerMs += Math.max(0, Date.now() - room.startedAt);
    if (move.kind === 'right') player.correct += 1;
  }
  table.turnId = null;
  room.startedAt = Date.now();
  tell(room, 'move');
  clock.schedule(room, table.over ? 'endTable' : 'nextTurn', (move.option === null ? 0 : LIFT_MS * TIMING.revealPace) + TIMING.ten.after[move.kind]);
}

export function nextTurn(room: Room) {
  const table = currentTable(room);
  if (!table || room.phase !== 'ten') return;
  if (!passTurn(table, present(room))) { endTable(room); return; }
  room.turnCount += 1;
  room.turnMs = TIMING.ten.turn;
  room.startedAt = Date.now();
  tell(room, 'turn');
  waitForMove(room);
}

const mayMove = (room: Room, userId: number, turn: number) =>
  room.phase === 'ten' && !room.paused && turn === room.turnCount && currentTable(room)?.turnId === userId && Date.now() >= room.startedAt - TIMING.grace;

export function openAt(room: Room, userId: number, turn: number, option: number) {
  if (!mayMove(room, userId, turn)) return;
  const move = openBowl(currentTable(room)!, option);
  if (move) played(room, move);
}

export function stopTurn(room: Room, userId: number, turn: number) {
  if (!mayMove(room, userId, turn)) return;
  const move = stopAt(currentTable(room)!);
  if (move) played(room, move);
}

// The time ran out, or the player left: the points are kept
export function turnRunsOut(room: Room) {
  const table = currentTable(room);
  if (room.phase !== 'ten' || !table) return;
  const move = stopAt(table, true);
  if (move) played(room, move);
}

// Nobody waits for a player who has left, unless everyone is away for a moment
export function passAbsent(room: Room) {
  const here = present(room);
  const turnId = room.phase === 'ten' && !room.paused ? currentTable(room)?.turnId : null;
  if (turnId && here.size > 0 && !here.has(turnId)) turnRunsOut(room);
}

export function endTable(room: Room) {
  const table = currentTable(room);
  if (room.phase !== 'ten' || !table) return;
  table.turnId = null;
  table.over = true;
  for (const { userId, points } of table.seats) {
    const player = room.players.get(userId);
    if (player) player.score += points;
  }
  const { fact } = table.question;
  const alone = room.order.length === 1;
  const last = room.index + 1 >= room.settings.count;
  const explainMs = room.settings.explain ? explanationMs(fact) : 0;
  const nextInMs = tableSteps({ alone, last, letters: fact.length, explainMs }).end * TIMING.revealPace;
  room.tableEnd = { alone, last, explainMs, nextInMs };
  room.startedAt = Date.now();
  broadcastRoom(room);
  tell(room, 'over');
  clock.schedule(room, 'nextRound', nextInMs);
}

// A table for the results of the game
export function playedTable(room: Room, index: number) {
  const { question: q, options, seats, opened } = room.tables[index]!;
  const pickedBy = (userId: number) => opened.filter(o => o.userId === userId);
  return {
    index, id: q.id, topic: q.topic, kind: 'ten' as const, text: q.text, options, stick: null, ends: null, clues: null, values: null,
    solution: solutionOf(room.tables[index]!), fact: q.fact, sources: q.sources, pot: { size: 0, chooserId: null, outcome: 'kept' as const, secrets: [] },
    results: seats.map(({ userId, points, state }) => ({
      userId, value: pickedBy(userId).map(o => o.option), points, bonus: 0, correct: state !== 'out' && points > 0, closest: false, pot: 0,
    })),
  };
}
