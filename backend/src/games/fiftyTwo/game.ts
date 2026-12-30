import { randomInt } from 'crypto';
import { countUsage } from '../../usage/counters';
import { logger } from '../../utils/logger';
import { FIFTY_TWO_PLAYERS, GOAL, standingsOf, type Score } from '../../../../shared/fiftyTwo';
import { isBot, isHelped, playsAlone } from '../cardRooms';
import { connectedPlayers } from '../clock';
import { shuffle, type Random } from '../shuffle';
import { chooseCard, chooseCards, tellsAloud } from './bots';
import { clock, TIMING } from './clock';
import { saveGame } from './records';
import { broadcastRoom, ensureHost, forgetAbsentPlayers, makeRoomInLobby, nothingDealt, type Room, type Step } from './rooms';
import {
  allAsked, answer, canTell, choosePicked, chooseSwap, dealCards, inTurn, isFull, nextRound, pickCards, playable, playCard, sayNext, scoreBest, scoreHands, startTelling, startTricks, straightFlushes, swapCards,
  takeTrick, type Table,
} from './table';

// 52: the course of a game. Five cards for everybody → three times: change cards and see who has the best hand, the third time
// after five tricks → the next deal, until somebody has 52 points. The rules of a deal are in table.ts, and here are the
// clock, the bots and the points.

const random: Random = limit => randomInt(limit);

export const isRunning = (room: Room) => room.phase !== 'lobby' && room.phase !== 'over';

// Nothing happens in an empty room: the game stays as it is until somebody comes back
const whenSomebodyIsHere = (step: Step, run: (room: Room) => void) => (room: Room) => {
  if (connectedPlayers(room).length === 0) room.held = step;
  else run(room);
};
const steps: Record<Step, (room: Room) => void> = { swap: startSwap, change, act, say, take, best, next };

clock.define({
  steps: Object.fromEntries(Object.entries(steps).map(([step, run]) => [step, whenSomebodyIsHere(step as Step, run)])) as typeof steps,
  isRunning,
  paused: broadcastRoom,
  shift: (room, pausedMs) => { if (room.ends) room.ends.at += pausedMs; },
  regrouped: (room) => { ensureHost(room); broadcastRoom(room); },
  resumed: broadcastRoom,
});

// Goes to the next step after this time, and shows the time to the players
function waitFor(room: Room, step: Step, totalMs: number, before = 0) {
  room.ends = { at: Date.now() + before + totalMs, totalMs };
  clock.schedule(room, step, before + totalMs);
}
// The same without showing it
function soon(room: Room, step: Step, ms: number) {
  room.ends = null;
  clock.schedule(room, step, ms);
}

export function startGame(room: Room) {
  clock.stop(room);
  forgetAbsentPlayers(room);
  const seats = shuffle([...room.players.keys(), ...room.bots.map(b => b.userId)], random);
  if (seats.length < FIFTY_TWO_PLAYERS.min) { broadcastRoom(room); return; }
  Object.assign(room, {
    ...nothingDealt(), playKind: room.players.size > 1 ? 'friends' : 'bots',
    scores: Object.fromEntries(seats.map(id => [id, 0])), won: Object.fromEntries(seats.map(id => [id, { hands: 0, tricks: 0, best: 0 }])),
  });
  for (const p of room.players.values()) p.missed = 0;
  countUsage(`fiftytwo_started_${room.playKind}`);
  // Drawn by lot who deals first
  deal(room, dealCards(seats, randomInt(seats.length), random));
}

function deal(room: Room, table: Table) {
  Object.assign(room, { phase: 'deal', table });
  soon(room, 'swap', TIMING.deal + TIMING.dealEach * table.seats.length);
  broadcastRoom(room);
}

// ---------- Changing cards ----------
function startSwap(room: Room) {
  const { seats, chosen } = room.table!;
  room.phase = 'swap';
  for (const id of seats) if (isBot(id) && !chosen[id]) chooseSwap(room.table!, id, chooseCards(room.table!, id, random));
  waitForChoices(room);
}
const undecided = (room: Room) => room.table!.seats.filter(id => !room.table!.chosen[id] && !playsAlone(room, id));

function waitForChoices(room: Room) {
  const nobody = undecided(room).length === 0;
  if (nobody) soon(room, 'change', TIMING.chosen);
  else if (!room.ends) waitFor(room, 'change', TIMING.swap);
  broadcastRoom(room);
}

function change(room: Room) {
  const table = room.table!;
  // Whoever has picked cards is here, although there was no time to decide
  for (const [id, player] of room.players) if (choosePicked(table, id)) player.missed = 0;
  // Somebody who has picked nothing in time keeps the cards. For somebody who is not here, the game chooses.
  for (const id of undecided(room)) { room.players.get(id)!.missed += 1; chooseSwap(table, id, []); }
  for (const id of table.seats) if (!table.chosen[id]) chooseSwap(table, id, chooseCards(table, id, random));
  swapCards(table);
  const flush = straightFlushes(table);
  if (flush) { showScore(room, flush, 'best', 'next', TIMING.best); return; }
  if (table.round === 3) {
    room.phase = 'trick';
    startTricks(table);
  } else {
    room.phase = 'call';
    startTelling(table);
  }
  goOn(room, TIMING.look);
}

// ---------- The turns ----------
const think = () => TIMING.bot + randomInt(TIMING.botMore + 1);

// Waits for the player in turn, or for the bot to think
function goOn(room: Room, before = 0) {
  const table = room.table!;
  const who = inTurn(table);
  if (playsAlone(room, who)) soon(room, 'act', before + think());
  else {
    waitFor(room, 'act', room.phase === 'call' ? TIMING.tell : TIMING.play, before);
    // Nobody is asked when there is nothing to tell. The others see the same clock, so they cannot know that from it.
    if (room.phase === 'call' && !canTell(table, who)) clock.schedule(room, 'act', before + TIMING.pass + randomInt(TIMING.passMore + 1));
  }
  broadcastRoom(room);
}

// A bot plays, or the time of the player is over
function act(room: Room) {
  const table = room.table!;
  const who = inTurn(table);
  const late = !playsAlone(room, who) && (room.phase === 'trick' || canTell(table, who));
  if (late) room.players.get(who)!.missed += 1;
  if (room.phase === 'trick') {
    if (playCard(table, who, chooseCard(table, random))) afterCard(room);
    return;
  }
  // A hand is not hidden without asking the player
  answer(table, who, isBot(who) ? tellsAloud(table, who, random) : canTell(table, who));
  afterAnswer(room);
}

function afterAnswer(room: Room) {
  if (!allAsked(room.table!)) { goOn(room); return; }
  soon(room, 'say', TIMING.say);
  broadcastRoom(room);
}
// The players compare their hands, one word at a time
function say(room: Room) {
  const table = room.table!;
  if (table.sayings.length === 0) { showScore(room, scoreHands(table), 'score', 'next', TIMING.score); return; }
  sayNext(table);
  soon(room, 'say', TIMING.say);
  broadcastRoom(room);
}

function afterCard(room: Room) {
  if (!isFull(room.table!)) { goOn(room); return; }
  soon(room, 'take', TIMING.trick);
  broadcastRoom(room);
}
function take(room: Room) {
  const score = takeTrick(room.table!);
  if (score) showScore(room, score, 'score', 'best', TIMING.score);
  else goOn(room, TIMING.taken);
}
function best(room: Room) {
  showScore(room, scoreBest(room.table!), 'best', 'next', TIMING.best);
}

// ---------- The points ----------
const WON = { hand: 'hands', trick: 'tricks', best: 'best', 'straight flush': 'best' } as const;
function showScore(room: Room, { what, winners, points }: Score, phase: 'score' | 'best', then: Step, ms: number) {
  for (const id of winners) {
    room.scores[id] = (room.scores[id] ?? 0) + points;
    room.won[id]![WON[what]] += 1;
  }
  room.phase = phase;
  waitFor(room, then, ms);
  broadcastRoom(room);
}

// The deal is always played to its end, although somebody already has 52 points. Only a straight flush ends the game at once.
const isDecided = ({ table, scores }: Room) =>
  table!.results.some(({ what }) => what === 'straight flush') || (table!.results.some(({ what }) => what === 'best') && Object.values(scores).some(points => points >= GOAL));

function next(room: Room) {
  const table = room.table!;
  if (isDecided(room)) { finishGame(room); return; }
  if (table.round < 3) {
    nextRound(table);
    room.ends = null;
    startSwap(room);
  } else deal(room, dealCards(table.seats, (table.dealer + 1) % table.seats.length, random, table));
}

// ---------- What a player does ----------
// The player is here, so the game does not play the cards for them
export function playerIsBack(room: Room, userId: number) {
  const player = room.players.get(userId);
  if (!player) return;
  const helped = isHelped(room, userId);
  player.missed = 0;
  if (helped && !room.paused) giveTurnBack(room, userId);
}
// The game was going to play for the player, who now has the whole turn
function giveTurnBack(room: Room, userId: number) {
  const table = room.table;
  if (!table) return;
  if (room.phase === 'swap' && !table.chosen[userId]) waitForChoices(room);
  else if ((room.phase === 'call' || room.phase === 'trick') && !allPlayed(room) && inTurn(table) === userId && !room.ends) goOn(room);
  else broadcastRoom(room);
}
const allPlayed = ({ phase, table }: Room) => (phase === 'call' ? allAsked(table!) : isFull(table!));

export function submitSwap(room: Room, userId: number, cards: string[]) {
  if (room.phase !== 'swap' || room.paused) return;
  playerIsBack(room, userId);
  if (chooseSwap(room.table!, userId, cards)) waitForChoices(room);
}
// Nobody is told about this, and it does not end the waiting
export function submitPicks(room: Room, userId: number, cards: string[]) {
  if (room.phase === 'swap' && !room.paused) pickCards(room.table!, userId, cards);
}
export function submitAnswer(room: Room, userId: number, aloud: boolean) {
  if (room.phase !== 'call' || room.paused || !canTell(room.table!, userId)) return;
  playerIsBack(room, userId);
  if (answer(room.table!, userId, aloud)) afterAnswer(room);
}
export function submitCard(room: Room, userId: number, card: string) {
  if (room.phase !== 'trick' || room.paused || !playable(room.table!, userId).includes(card)) return;
  playerIsBack(room, userId);
  if (playCard(room.table!, userId, card)) afterCard(room);
}

// ---------- Coming and going ----------
export function playerArrived(room: Room, userId: number) {
  if (!isRunning(room)) { makeRoomInLobby(room); return; }
  if (room.paused || room.expected) return;
  const step = room.held;
  room.held = null;
  room.players.get(userId)!.missed = 0;
  // What was held is done now. Only a decision of this player gets its whole time again.
  if (step === 'change' && !room.table!.chosen[userId]) { room.ends = null; waitForChoices(room); return; }
  if (step === 'act') { goOn(room); return; }
  if (step !== null) { clock.go(room, step); return; }
  if (room.phase === 'swap' && !room.table!.chosen[userId]) { giveTurnBack(room, userId); return; }
  if ((room.phase === 'call' || room.phase === 'trick') && !allPlayed(room) && inTurn(room.table!) === userId && !room.ends) goOn(room);
}

// Somebody left. If they are the only one who is waited for, the others do not wait for long.
export function stopWaiting(room: Room) {
  if (room.paused || !room.ends || connectedPlayers(room).length === 0) return;
  const swapping = room.phase === 'swap';
  const turn = room.phase === 'call' || room.phase === 'trick';
  if (!(swapping && undecided(room).length === 0) && !(turn && isHelped(room, inTurn(room.table!)))) return;
  if (room.ends.at - Date.now() <= TIMING.away) return;
  room.ends.at = Date.now() + TIMING.away;
  clock.schedule(room, swapping ? 'change' : 'act', TIMING.away);
  broadcastRoom(room);
}

// ---------- The end ----------
function finishGame(room: Room) {
  clock.stop(room);
  const { scores, table, won } = room;
  const standings = standingsOf(scores, table!.results);
  // Equal points share the victory
  const winners = standings.filter(s => s.place === 1).map(s => s.userId);
  room.phase = 'over';
  room.ends = null;
  for (const id of winners) room.wins[id] = (room.wins[id] ?? 0) + 1;
  countUsage(`fiftytwo_finished_${room.playKind}`);
  broadcastRoom(room);

  saveGame(
    { roomCode: room.code, deals: table!.deal, players: standings.length, straightFlush: table!.results.some(({ what }) => what === 'straight flush') },
    standings.filter(s => !isBot(s.userId)).map(({ userId, place, points }) => ({
      userId, placement: place, points, handsWon: won[userId]!.hands + won[userId]!.best, tricksWon: won[userId]!.tricks,
    })),
  ).catch(err => logger.error({ err }, 'saving the game of 52 failed'));
}

export function backToLobby(room: Room) {
  clock.stop(room);
  forgetAbsentPlayers(room);
  Object.assign(room, { ...nothingDealt(), phase: 'lobby' });
  broadcastRoom(room);
}
