import { randomInt } from 'crypto';
import { countUsage } from '../../usage/counters';
import { logger } from '../../utils/logger';
import { LAST_CARD_PLAYERS, standingsOf, type Colour } from '../../../../shared/lastCard';
import { isBot, isHelped, playsAlone } from '../cardRooms';
import { connectedPlayers } from '../clock';
import { shuffle, type Random } from '../shuffle';
import { chooseMove } from './bots';
import { clock, TIMING } from './clock';
import { saveGame } from './records';
import { broadcastRoom, ensureHost, forgetAbsentPlayers, makeRoomForPeople, nothingDealt, type Room, type Step } from './rooms';
import {
  callLastCard, catchForgetter, deal, doubtCard, drawCard, inTurn, keepCard, openRound, throwCard, type Table,
} from './table';

// Last Card: the course of a game. The cards are dealt → the players take turns → the cards left are counted → the next round,
// until somebody has enough points. The rules of a round are in table.ts, and here are the clock, the bots and the points.

const random: Random = limit => randomInt(limit);

export const isRunning = (room: Room) => room.phase !== 'lobby' && room.phase !== 'over';

// Nothing happens in an empty room: the game stays as it is until somebody comes back
const whenSomebodyIsHere = (step: Step, run: (room: Room) => void) => (room: Room) => {
  if (connectedPlayers(room).length === 0) room.held = step;
  else run(room);
};

clock.define({
  steps: {
    open: whenSomebodyIsHere('open', open),
    act: whenSomebodyIsHere('act', act),
    notice: whenSomebodyIsHere('notice', notice),
    nextRound: whenSomebodyIsHere('nextRound', nextRound),
  },
  isRunning,
  paused: broadcastRoom,
  shift: (room, pausedMs) => { if (room.ends) room.ends.at += pausedMs; },
  regrouped: (room) => { ensureHost(room); broadcastRoom(room); },
  resumed: broadcastRoom,
});

// Goes to the next step after this time, and shows the time to the players
function waitFor(room: Room, step: Step, totalMs: number, showing = 0) {
  room.ends = { at: Date.now() + showing + totalMs, totalMs };
  clock.schedule(room, step, showing + totalMs);
}

export function startGame(room: Room) {
  clock.stop(room);
  forgetAbsentPlayers(room);
  const seats = shuffle([...room.players.keys(), ...room.bots.map(b => b.userId)], random);
  if (seats.length < LAST_CARD_PLAYERS.min) { broadcastRoom(room); return; }
  const nobody = () => Object.fromEntries(seats.map(id => [id, 0]));
  Object.assign(room, { ...nothingDealt(), scores: nobody(), won: nobody(), playKind: room.players.size > 1 ? 'friends' : 'bots' });
  for (const p of room.players.values()) p.missed = 0;
  countUsage(`lastcard_started_${room.playKind}`);
  // Drawn by lot who begins the first round. The turn to begin goes around the table.
  dealRound(room, deal(seats, randomInt(seats.length), room.settings.stacking, random));
}

function dealRound(room: Room, table: Table) {
  Object.assign(room, { phase: 'deal', table, round: room.round + 1, noticer: null, ends: null });
  clock.schedule(room, 'open', TIMING.deal + TIMING.dealEach * table.seats.length);
  broadcastRoom(room);
}

function nextRound(room: Room) {
  const { seats, first, news } = room.table!;
  if (isDecided(room)) finishGame(room);
  else dealRound(room, deal(seats, (first + 1) % seats.length, room.settings.stacking, random, news));
}

// ---------- The turns ----------
// How long the devices show what has happened since the number
function showing(table: Table, since: number) {
  return table.news.filter(item => item.n > since).reduce((ms, item) => ms + TIMING.show[item.kind], 0);
}
const lastNews = (table: Table) => table.news[table.news.length - 1]?.n ?? 0;

function open(room: Room) {
  const before = lastNews(room.table!);
  room.phase = 'play';
  openRound(room.table!, random);
  goOn(room, before);
}

// Runs a move of a player or a bot. Returns whether the rules allowed it.
function move(room: Room, run: (table: Table) => boolean): boolean {
  const table = room.table!;
  const [before, turn, drawn] = [lastNews(table), table.turn, table.drawn];
  if (!run(table)) return false;
  if (table.result) finishRound(room);
  // The player has drawn a card that may be thrown, and has time to look at it
  else if (table.turn === turn && drawn === null && table.drawn !== null && room.ends) {
    waitFor(room, 'act', Math.max(TIMING.drawn, room.ends.at - Date.now()));
    broadcastRoom(room);
  } else goOn(room, before);
  return true;
}

// Waits for the player in turn, or for the bot to think
function goOn(room: Room, before = lastNews(room.table!)) {
  const table = room.table!;
  const who = inTurn(table);
  const wait = showing(table, before);
  room.noticer = null;
  if (playsAlone(room, who)) {
    room.ends = null;
    const think = TIMING.bot + randomInt(TIMING.botMore + 1);
    clock.schedule(room, 'act', wait + (table.forgot === null ? think : Math.max(think, TIMING.notice)));
  } else waitFor(room, 'act', TIMING.turn, wait);
  if (table.forgot !== null) lookForNoticer(room, wait);
  broadcastRoom(room);
}

// About every other time a bot sees that somebody did not say "Last card!". It says so before the next player goes on.
function lookForNoticer(room: Room, wait: number) {
  const table = room.table!;
  const bots = table.seats.filter(id => isBot(id) && id !== table.forgot);
  if (bots.length === 0 || randomInt(2) === 0) return;
  room.noticer = bots[randomInt(bots.length)]!;
  clock.schedule(room, 'notice', wait + TIMING.notice * (0.55 + randomInt(40) / 100));
}

function notice(room: Room) {
  const { table, noticer } = room;
  room.noticer = null;
  if (noticer !== null && catchForgetter(table!, noticer, random)) { goOnWithTurn(room); return; }
  goOn(room);
}

// The turn goes on where it was: a player keeps the time that was left
function goOnWithTurn(room: Room) {
  if (room.ends) {
    clock.schedule(room, 'act', Math.max(0, room.ends.at - Date.now()));
    broadcastRoom(room);
  } else goOn(room, lastNews(room.table!) - 1);
}

// A bot plays, or the time of the player is over
function act(room: Room) {
  const table = room.table!;
  const who = inTurn(table);
  if (!playsAlone(room, who)) {
    room.players.get(who)!.missed += 1;
    // The game draws a card for the player
    move(room, t => (t.drawn === null ? drawCard(t, who, random) && (keepCard(t, who) || true) : keepCard(t, who)));
    return;
  }
  const next = chooseMove(table, random);
  move(room, t => {
    if (next.do === 'draw') return drawCard(t, who, random);
    if (next.do === 'keep') return keepCard(t, who);
    if (next.do === 'doubt') return doubtCard(t, who, random);
    if (next.say) callLastCard(t, who);
    return throwCard(t, who, next.card, next.colour, random);
  });
}

// ---------- What a player does ----------
const canPlay = (room: Room) => room.phase === 'play' && !room.paused;

// The player is here, so the game does not play the cards for them
export function playerIsBack(room: Room, userId: number) {
  const player = room.players.get(userId);
  if (!player) return;
  const helped = isHelped(room, userId);
  player.missed = 0;
  if (!helped || !canPlay(room)) return;
  if (inTurn(room.table!) === userId && !room.ends) goOn(room);
  else broadcastRoom(room);
}

type Action = { do: 'throw'; card: number; colour?: Colour } | { do: 'draw' | 'keep' | 'doubt' };

export function submitMove(room: Room, userId: number, action: Action) {
  if (!canPlay(room)) return;
  playerIsBack(room, userId);
  move(room, table => {
    if (action.do === 'throw') return throwCard(table, userId, action.card, action.colour ?? null, random);
    return { draw: drawCard, keep: keepCard, doubt: doubtCard }[action.do](table, userId, random);
  });
}

export function submitCall(room: Room, userId: number) {
  if (!canPlay(room)) return;
  playerIsBack(room, userId);
  // The bot that was just about to notice is too late
  if (callLastCard(room.table!, userId)) stopNoticing(room);
}

export function submitCatch(room: Room, userId: number) {
  if (!canPlay(room)) return;
  playerIsBack(room, userId);
  if (catchForgetter(room.table!, userId, random)) stopNoticing(room);
}

function stopNoticing(room: Room) {
  if (room.noticer === null) { broadcastRoom(room); return; }
  room.noticer = null;
  goOnWithTurn(room);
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
  if (step !== null && step !== 'act') { clock.go(room, step); return; }
  room.players.get(userId)!.missed = 0;
  if (room.phase !== 'play') return;
  // The game was going to play for the player, who now has the whole turn
  if (step === 'act' || (inTurn(room.table!) === userId && !room.ends)) goOn(room);
}

// Somebody left. If it is their turn, the others do not wait for long.
export function stopWaiting(room: Room) {
  if (room.phase !== 'play' || room.paused || !room.ends || connectedPlayers(room).length === 0) return;
  if (!isHelped(room, inTurn(room.table!)) || room.ends.at - Date.now() <= TIMING.away) return;
  const { noticer } = room;
  room.ends.at = Date.now() + TIMING.away;
  if (noticer === null) clock.schedule(room, 'act', TIMING.away);
  broadcastRoom(room);
}

// ---------- The end ----------
const isDecided = ({ settings: { target }, scores }: Room) => target === 0 || Object.values(scores).some(points => points >= target);

function finishRound(room: Room) {
  const { winner, points } = room.table!.result!;
  room.scores[winner] = (room.scores[winner] ?? 0) + points;
  room.won[winner] = (room.won[winner] ?? 0) + 1;
  room.phase = 'round';
  room.noticer = null;
  waitFor(room, 'nextRound', isDecided(room) ? TIMING.last : TIMING.round);
  broadcastRoom(room);
}

function finishGame(room: Room) {
  clock.stop(room);
  const { settings: { target, stacking }, scores, round, table, won } = room;
  const standings = standingsOf(target, scores, table!.result!);
  // Only one can win a round, and with it the points that end the game
  const winner = standings[0]!.userId;
  room.phase = 'over';
  room.ends = null;
  room.wins[winner] = (room.wins[winner] ?? 0) + 1;
  countUsage(`lastcard_finished_${room.playKind}`);
  broadcastRoom(room);

  saveGame(
    { roomCode: room.code, target, stacking, rounds: round, players: standings.length, winnerId: isBot(winner) ? null : winner },
    standings.filter(s => !isBot(s.userId)).map(({ userId, place, points }) => ({ userId, placement: place, points, roundsWon: won[userId] ?? 0 })),
  ).catch(err => logger.error({ err }, 'saving the game of Last Card failed'));
}

export function backToLobby(room: Room) {
  clock.stop(room);
  forgetAbsentPlayers(room);
  Object.assign(room, { ...nothingDealt(), phase: 'lobby' });
  broadcastRoom(room);
}
