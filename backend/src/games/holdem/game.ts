import { randomInt } from 'crypto';
import { countUsage } from '../../usage/counters';
import { logger } from '../../utils/logger';
import { HOLDEM_PLAYERS, standingsOf } from '../../../../shared/holdem';
import { isBot, isHelped, playsAlone } from '../cardRooms';
import { connectedPlayers } from '../clock';
import { shuffle, type Random } from '../shuffle';
import { chooseMove } from './bots';
import { clock, TIMING } from './clock';
import { saveGame } from './records';
import { broadcastRoom, ensureHost, forgetAbsentPlayers, makeRoomForPeople, nothingDealt, type Room, type Step } from './rooms';
import { act, collect, dealHand, isRunOut, newGame, openAll, openNext, optionsOf, payPots, scoresOf, showHands, stillIn, type Move } from './table';

// Texas hold'em: the course of a game. Two cards for everybody → bets → three, one and one shared card with bets after each →
// the best hand gets the pot → the next hand, until one player has all the chips or the hands have been played. The rules of a
// hand are in table.ts, and here are the clock, the bots and the end.

const random: Random = limit => randomInt(limit);

export const isRunning = (room: Room) => room.phase !== 'lobby' && room.phase !== 'over';

// Nothing happens in an empty room: the game stays as it is until somebody comes back
const whenSomebodyIsHere = (step: Step, run: (room: Room) => void) => (room: Room) => {
  if (connectedPlayers(room).length === 0) room.held = step;
  else run(room);
};
const steps: Record<Step, (room: Room) => void> = { begin: goOn, act: decide, board, pay, next };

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
  if (seats.length < HOLDEM_PLAYERS.min) { broadcastRoom(room); return; }
  Object.assign(room, {
    ...nothingDealt(), playKind: room.players.size > 1 ? 'friends' : 'bots', won: Object.fromEntries(seats.map(id => [id, { hands: 0, most: 0 }])),
    // Drawn by lot who deals first
    table: newGame(room.settings.game, seats, randomInt(seats.length)),
  });
  for (const p of room.players.values()) p.missed = 0;
  countUsage(`holdem_started_${room.playKind}`);
  deal(room);
}

function deal(room: Room) {
  const table = room.table!;
  dealHand(table, random);
  room.phase = 'deal';
  soon(room, 'begin', TIMING.deal + TIMING.dealEach * table.dealt.length);
  broadcastRoom(room);
}

// ---------- Bets ----------
// Waits for the player in turn, or for the bot to think. When everybody has decided, the bets go to the pot.
function goOn(room: Room) { waitForTurn(room, 0); }
function waitForTurn(room: Room, before: number) {
  const table = room.table!;
  if (table.turn === null) { closeBets(room); return; }
  room.phase = 'bet';
  if (isBot(table.turn)) {
    const hard = (optionsOf(table, table.turn)?.call ?? 0) > table.blinds.big * 2 ? TIMING.botHard : 0;
    soon(room, 'act', before + TIMING.bot + hard + randomInt(TIMING.botMore + 1));
  } else if (isHelped(room, table.turn)) soon(room, 'act', before + TIMING.helped);
  else waitFor(room, 'act', TIMING.bet, before);
  broadcastRoom(room);
}

// A bot decides, or the time of the player is over. The chips of somebody who is not here are not risked: the game checks if it
// costs nothing, and folds if it does.
function decide(room: Room) {
  const table = room.table!;
  const who = table.turn;
  if (who === null) return;
  if (!playsAlone(room, who)) room.players.get(who)!.missed += 1;
  const free = optionsOf(table, who)!.call === 0;
  const done = act(table, who, isBot(who) ? chooseMove(table, who, random) : { do: free ? 'call' : 'fold' });
  if (!done) act(table, who, { do: free ? 'call' : 'fold' });
  goOn(room);
}

function closeBets(room: Room) {
  const table = room.table!;
  collect(table);
  if (stillIn(table).length === 1) { pay(room); return; }
  if (isRunOut(table)) openAll(table);
  room.phase = 'board';
  soon(room, 'board', table.shared.length === 5 ? TIMING.collect / 2 : TIMING.collect);
  broadcastRoom(room);
}

function board(room: Room) {
  const table = room.table!;
  if (table.shared.length === 5) { show(room); return; }
  openNext(table);
  if (table.turn !== null) { waitForTurn(room, TIMING.look); return; }
  // Everybody who is left has bet everything, so only the cards decide
  room.phase = 'board';
  soon(room, 'board', table.shared.length === 4 ? TIMING.river : TIMING.runOut);
  broadcastRoom(room);
}

// ---------- The end of a hand ----------
function show(room: Room) {
  showHands(room.table!);
  room.phase = 'show';
  soon(room, 'pay', TIMING.show);
  broadcastRoom(room);
}

function pay(room: Room) {
  const table = room.table!;
  const opened = Object.keys(table.open).length > 0;
  payPots(table);
  for (const { by, amount } of table.wins) {
    const won = room.won[by]!;
    won.hands += 1;
    won.most = Math.max(won.most, amount);
  }
  room.phase = 'end';
  waitFor(room, 'next', opened ? TIMING.won : TIMING.fold);
  broadcastRoom(room);
}

// The game is over when one player has all the chips, when the hands have been played, or when only bots would go on
function isDecided({ table, settings }: Room) {
  if (table!.game === 'table') return table!.hand >= settings.hands;
  const left = table!.seats.filter(id => !(id in table!.out));
  return left.length < 2 || left.every(isBot);
}

function next(room: Room) {
  if (isDecided(room)) finishGame(room);
  else deal(room);
}

// ---------- What a player does ----------
// The player is here, so the game does not decide for them
export function playerIsBack(room: Room, userId: number) {
  const player = room.players.get(userId);
  if (!player) return;
  const helped = isHelped(room, userId);
  player.missed = 0;
  if (!helped || room.paused || !room.table) return;
  if (room.phase === 'bet' && room.table.turn === userId && !room.ends) goOn(room);
  else broadcastRoom(room);
}

export function submitMove(room: Room, userId: number, move: Move) {
  if (room.phase !== 'bet' || room.paused || room.table!.turn !== userId) return;
  playerIsBack(room, userId);
  if (act(room.table!, userId, move)) goOn(room);
}

// ---------- Coming and going ----------
export function playerArrived(room: Room, userId: number) {
  if (!isRunning(room)) {
    const bots = room.bots.length;
    makeRoomForPeople(room);
    if (room.bots.length < bots) broadcastRoom(room);
    return;
  }
  if (room.paused || room.expected) return;
  const step = room.held;
  room.held = null;
  room.players.get(userId)!.missed = 0;
  // What was held is done now. Only a decision of this player gets its whole time again.
  if (step === 'act') { goOn(room); return; }
  if (step !== null) { clock.go(room, step); return; }
  if (room.phase === 'bet' && room.table!.turn === userId && !room.ends) goOn(room);
}

// Somebody left. If it is their turn, the others do not wait for long.
export function stopWaiting(room: Room) {
  if (room.paused || !room.ends || connectedPlayers(room).length === 0) return;
  if (room.phase !== 'bet' || room.table!.turn === null || !isHelped(room, room.table!.turn)) return;
  if (room.ends.at - Date.now() <= TIMING.away) return;
  room.ends.at = Date.now() + TIMING.away;
  clock.schedule(room, 'act', TIMING.away);
  broadcastRoom(room);
}

// ---------- The end ----------
function finishGame(room: Room) {
  clock.stop(room);
  const { won } = room;
  const table = room.table!;
  const standings = standingsOf(scoresOf(table), table.out);
  room.phase = 'over';
  room.ends = null;
  for (const { userId, place } of standings) if (place === 1) room.wins[userId] = (room.wins[userId] ?? 0) + 1;
  countUsage(`holdem_finished_${room.playKind}`);
  broadcastRoom(room);

  saveGame(
    { roomCode: room.code, game: table.game, hands: table.hand, players: standings.length },
    standings.filter(s => !isBot(s.userId)).map(({ userId, place, score }) => ({ userId, placement: place, chips: score, potsWon: won[userId]!.hands, biggestPot: won[userId]!.most })),
  ).catch(err => logger.error({ err }, "saving the game of hold'em failed"));
}

export function backToLobby(room: Room) {
  clock.stop(room);
  forgetAbsentPlayers(room);
  Object.assign(room, { ...nothingDealt(), phase: 'lobby' });
  broadcastRoom(room);
}
