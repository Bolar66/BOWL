import { randomInt } from 'crypto';
import { countUsage } from '../../usage/counters';
import { logger } from '../../utils/logger';
import {
  drawBracket, isMatch, KNOCKOUT_PLAYERS, matchesOf, otherSide, placeAfter, playersOf, sideOf, type EndedBy, type Side,
} from '../../../../shared/knockout';
import { SYMBOLS_BY_MODE, beats } from '../../../../shared/kpsl';
import { connectedPlayers } from '../clock';
import { clock, TIMING } from './clock';
import { saveCup } from './records';
import { broadcastRoom, ensureHost, makeRoomForPeople, nothingDrawn, type Room, type Step } from './rooms';

// Knockout: the course of a cup. The names are drawn → the next match is shown and the others guess → the rounds of the match
// → the next match … → the final. One match is played at a time, so that everybody sees all of them.

export const isRunning = (room: Room) => room.phase !== 'lobby' && room.phase !== 'over';

// Nothing happens in an empty room: the cup stays as it is until somebody comes back
const whenSomebodyIsHere = (step: Step, run: (room: Room) => void) => (room: Room) => {
  if (connectedPlayers(room).length === 0) room.held = step;
  else run(room);
};

clock.define({
  steps: {
    nextMatch: whenSomebodyIsHere('nextMatch', nextMatch),
    nextRound: whenSomebodyIsHere('nextRound', nextRound),
    timeUp: whenSomebodyIsHere('timeUp', showHands),
  },
  isRunning,
  paused: broadcastRoom,
  shift: (room, pausedMs) => { if (room.ends) room.ends.at += pausedMs; },
  regrouped: (room) => { ensureHost(room); broadcastRoom(room); },
  resumed: broadcastRoom,
});

export function playerArrived(room: Room) {
  makeRoomInLobby(room);
  const step = room.held;
  if (step === null || room.paused || room.expected) return;
  room.held = null;
  clock.go(room, step);
}

// The results still tell of the bots that played, so there it waits for the next cup
function makeRoomInLobby(room: Room) {
  if (room.phase !== 'lobby') return;
  const bots = room.bots.length;
  makeRoomForPeople(room);
  if (room.bots.length < bots) broadcastRoom(room);
}

// Goes to the next step after this time, and shows the time to the players
function waitFor(room: Room, step: Step, ms: number) {
  room.ends = { at: Date.now() + ms, totalMs: ms };
  clock.schedule(room, step, ms);
}

const isBot = (userId: number) => userId < 0;
const isHere = (room: Room, userId: number) => isBot(userId) || !!room.players.get(userId)?.sockets.size;

function shuffled<T>(list: T[]): T[] {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

// Players who left during a cup are not carried over to the next one
function forgetAbsentPlayers(room: Room) {
  for (const p of [...room.players.values()]) if (p.sockets.size === 0) room.players.delete(p.userId);
  makeRoomForPeople(room);
}

const kindOf = (room: Room) => (room.bracket.filter(id => id !== null && !isBot(id)).length > 1 ? 'friends' : 'bots');

export function startGame(room: Room) {
  clock.stop(room);
  forgetAbsentPlayers(room);
  const players = [...room.players.keys(), ...room.bots.map(b => b.userId)];
  if (players.length < KNOCKOUT_PLAYERS.min) { broadcastRoom(room); return; }
  Object.assign(room, { ...nothingDrawn(), phase: 'draw', bracket: drawBracket(shuffled(players)) });
  room.guesses.clear();
  countUsage(`knockout_started_${kindOf(room)}`);
  waitFor(room, 'nextMatch', TIMING.draw + TIMING.drawEach * players.length);
  broadcastRoom(room);
}

// ---------- Before a match ----------
function nextMatch(room: Room) {
  const match = matchesOf(room.bracket).find(m => room.bracket[m] === null);
  if (match === undefined) { finishCup(room); return; }
  Object.assign(room, { phase: 'break', match, score: [0, 0], round: 0, picks: [null, null], idle: 0, shown: null });
  room.guesses.clear();
  waitFor(room, 'nextRound', guessersOf(room).length > 0 ? TIMING.guess : TIMING.look);
  broadcastRoom(room);
}

// Everybody who is here and does not play in the match
const guessersOf = (room: Room) => connectedPlayers(room).map(p => p.userId).filter(id => sideOf(room.bracket, room.match!, id) === null);

export function submitGuess(room: Room, userId: number, match: number, side: Side) {
  if (room.phase !== 'break' || room.paused || match !== room.match || sideOf(room.bracket, match, userId) !== null) return;
  room.guesses.set(userId, side);
  startWhenGuessed(room);
  broadcastRoom(room);
}

// Everybody has guessed: the match begins soon, but not before the players have seen that it is their turn
export function startWhenGuessed(room: Room) {
  if (room.phase !== 'break' || room.paused || !room.ends || !guessersOf(room).every(id => room.guesses.has(id))) return;
  const { at, totalMs } = room.ends;
  const left = Math.max(TIMING.guessed, at - totalMs + TIMING.look - Date.now());
  if (left < at - Date.now()) waitFor(room, 'nextRound', left);
}

// ---------- A round ----------
function nextRound(room: Room) {
  const players = playersOf(room.bracket, room.match!);
  const here = players.map(id => isHere(room, id));
  // A player who is not here loses the match. During a round there is still time to come back.
  if (!here[0] || !here[1]) {
    const lots = here[0] === here[1];
    endMatch(room, lots ? (randomInt(2) as Side) : here[0] ? 0 : 1, lots ? 'lots' : 'walkover', [null, null]);
    return;
  }
  const symbols = SYMBOLS_BY_MODE[room.settings.mode];
  Object.assign(room, {
    phase: 'pick', round: room.round + 1, shown: null,
    picks: players.map(id => (isBot(id) ? symbols[randomInt(symbols.length)]! : null)),
  });
  waitFor(room, 'timeUp', players.every(isBot) ? TIMING.bots : room.round === 1 ? TIMING.first : TIMING.later);
  broadcastRoom(room);
}

export function submitPick(room: Room, userId: number, match: number, round: number, symbol: string) {
  if (room.phase !== 'pick' || room.paused || match !== room.match || round !== room.round) return;
  const side = sideOf(room.bracket, match, userId);
  if (side === null || room.picks[side] !== null || !SYMBOLS_BY_MODE[room.settings.mode].includes(symbol)) return;
  room.picks[side] = symbol;
  broadcastRoom(room);
  if (room.picks[otherSide(side)] !== null) clock.schedule(room, 'timeUp', TIMING.settle);
}

function roundWinner(room: Room): Side | null {
  const [a, b] = room.picks;
  if (a === null || b === null) return a === b ? null : a === null ? 1 : 0;
  if (beats(room.settings.mode, a, b)) return 0;
  return beats(room.settings.mode, b, a) ? 1 : null;
}

function showHands(room: Room) {
  const hands = room.picks;
  const winner = roundWinner(room);
  room.idle = hands[0] === null && hands[1] === null ? room.idle + 1 : 0;
  // Neither of them is picking, and the others are waiting
  if (room.idle >= 2) { endMatch(room, randomInt(2) as Side, 'lots', hands); return; }
  if (winner !== null) {
    room.score[winner] += 1;
    if (room.score[winner] >= room.settings.wins) { endMatch(room, winner, 'win', hands); return; }
  }
  Object.assign(room, { phase: 'shown', shown: { hands, winner, through: null }, ends: null });
  clock.schedule(room, 'nextRound', winner === null ? TIMING.drawn : TIMING.won);
  broadcastRoom(room);
}

function endMatch(room: Room, winner: Side, by: EndedBy, hands: Room['picks']) {
  const match = room.match!;
  room.bracket[match] = playersOf(room.bracket, match)[winner];
  room.results[match] = { score: room.score, by };
  for (const [userId, side] of room.guesses) {
    const { right, of } = room.tally[userId] ?? { right: 0, of: 0 };
    room.tally[userId] = { right: right + (side === winner ? 1 : 0), of: of + 1 };
  }
  Object.assign(room, { phase: 'shown', shown: { hands, winner, through: by }, ends: null });
  clock.schedule(room, 'nextMatch', match === 1 ? TIMING.champion : TIMING.through);
  broadcastRoom(room);
}

// ---------- The end ----------
function finishCup(room: Room) {
  clock.stop(room);
  const { bracket, results, settings, tally } = room;
  const champion = bracket[1]!;
  room.phase = 'over';
  room.cups[champion] = (room.cups[champion] ?? 0) + 1;
  countUsage(`knockout_finished_${kindOf(room)}`);
  broadcastRoom(room);

  // Every player lost one match, except the winner
  const place = new Map(Object.keys(results).map(Number).map(m => [playersOf(bracket, m).find(id => id !== bracket[m])!, placeAfter(m)]));
  const players = [...new Set(bracket.filter((id): id is number => id !== null && !isBot(id)))];
  saveCup(
    { roomCode: room.code, mode: settings.mode, wins: settings.wins, players: new Set(bracket.filter(id => id !== null)).size, championId: isBot(champion) ? null : champion },
    players.map(userId => ({
      userId,
      placement: place.get(userId) ?? 1,
      won: bracket.filter((id, m) => id === userId && isMatch(bracket, m)).length,
      guesses: tally[userId]?.of ?? 0,
      right: tally[userId]?.right ?? 0,
    })),
  ).catch(err => logger.error({ err }, 'saving the knockout cup failed'));
}

export function backToLobby(room: Room) {
  clock.stop(room);
  forgetAbsentPlayers(room);
  Object.assign(room, { ...nothingDrawn(), phase: 'lobby' });
  room.guesses.clear();
  broadcastRoom(room);
}
