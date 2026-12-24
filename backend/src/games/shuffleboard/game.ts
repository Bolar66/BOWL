import { randomInt } from 'crypto';
import { countUsage } from '../../usage/counters';
import { logger } from '../../utils/logger';
import {
  count, isPossible, other, play, WEIGHTS, type ShuffleboardResult, type Shot, type Team, type Thrown,
} from '../../../../shared/shuffleboard';
import { connectedPlayers } from '../clock';
import { chooseShot } from './bot';
import { clock, TIMING } from './clock';
import { saveGame } from './records';
import { broadcastRoom, ensureHost, newTable, newTallies, publicTurn, roomEmit, rooms, type Player, type Room } from './rooms';

// Shuffleboard: the course of a game. A turn is one throw. The server counts it to the end at once and tells everybody, and
// the devices show the slide in their own time. When the device of the next player has shown it, the clock of the turn starts.

export const isRunning = (room: Room) => room.phase === 'playing';

clock.define({
  steps: { startClock, timeUp: ottoThrows },
  isRunning,
  paused: broadcastRoom,
  shift: (room, pausedMs) => { if (room.turn) room.turn.startedAt += pausedMs; },
  regrouped: (room) => { ensureHost(room); broadcastRoom(room); },
  resumed: (room) => {
    broadcastRoom(room);
    roomEmit(room, 'sb:resumed', { turn: publicTurn(room) });
    // Otto may have been stopped in the middle of its thoughts, and somebody may have left
    stopWaiting(room);
  },
});

// Players who left during a game are not carried over to the next one
function forgetAbsentPlayers(room: Room) {
  for (const p of [...room.players.values()]) if (p.sockets.size === 0) room.players.delete(p.userId);
}

export function startGame(room: Room) {
  clock.stop(room);
  forgetAbsentPlayers(room);
  const friend = [...room.players.keys()].find(id => id !== room.hostId) ?? null;
  // A game with friends needs two players
  if (!room.solo && friend === null) { broadcastRoom(room); return; }
  Object.assign(room, {
    phase: 'playing', teams: [room.hostId, friend], table: newTable(randomInt(2) as Team, room.table.index + 1), tally: newTallies(),
    turn: null, thinking: null, lastOver: null,
  });
  // Every device tells when it has the table on the screen
  for (const p of room.players.values()) Object.assign(p, { shown: -1, missed: 0 });
  room.playKind = room.solo ? 'solo' : 'friends';
  countUsage(`shuffleboard_started_${room.playKind}`);
  broadcastRoom(room);
  roomEmit(room, 'sb:started', { table: room.table });
  openTurn(room);
}

// ---------- The turn ----------
// Null when Otto plays the side
function inTurn(room: Room): Player | null {
  const id = room.teams[room.table.team];
  return id === null ? null : room.players.get(id) ?? null;
}

// Waits for the next throw. Nothing happens in an empty room: the game stays as it is until somebody comes back.
function openTurn(room: Room) {
  clearTimeout(room.timer);
  room.scheduled = null;
  room.turn = null;
  if (connectedPlayers(room).length === 0) return;
  const player = inTurn(room);
  if (!player) { ottoThrows(room); return; }
  // Alone against Otto there is nobody who would have to wait
  if (room.solo) return;
  if (player.sockets.size === 0 || player.shown >= room.table.index) { startClock(room); return; }
  clock.schedule(room, 'startClock', room.table.stones.length === 0 && room.table.round > 1 ? TIMING.showRound : TIMING.show);
}

function startClock(room: Room) {
  const player = inTurn(room);
  const gone = !player || (player.sockets.size === 0 && player.missed > 0);
  room.turn = { startedAt: Date.now(), timeMs: gone ? TIMING.missing : TIMING.turn };
  roomEmit(room, 'sb:turn', { turn: publicTurn(room) });
  clock.schedule(room, 'timeUp', room.turn.timeMs + TIMING.grace);
}

// A device has shown the throws up to this number to the end
export function deviceHasShown(room: Room, userId: number, index: number) {
  const player = room.players.get(userId);
  if (!player || !isRunning(room) || index > room.table.index) return;
  player.shown = Math.max(player.shown, index);
  if (room.scheduled?.step === 'startClock' && !room.paused && inTurn(room) === player && player.shown >= room.table.index) startClock(room);
}

// Somebody left, came back or the game goes on after a pause
export function stopWaiting(room: Room) {
  if (!isRunning(room) || room.paused || room.thinking !== null) return;
  const running = room.scheduled?.step === 'timeUp';
  // The clock is running, and whoever is in turn may still come back. In an empty room it stops.
  if (running && connectedPlayers(room).length > 0) return;
  openTurn(room);
}

export function playerArrived(room: Room, userId: number) {
  if (!isRunning(room) || room.paused || room.expected) return;
  const player = inTurn(room);
  // The time was short, because nobody expected the player back
  const hurried = player?.userId === userId && room.turn?.timeMs === TIMING.missing;
  if (room.thinking === null && (hurried || !room.scheduled)) openTurn(room);
}

// ---------- The throw ----------
export function submitThrow(room: Room, userId: number, index: number, shot: Shot) {
  const { table } = room;
  if (!isRunning(room) || room.paused || room.thinking !== null || index !== table.index || room.teams[table.team] !== userId || !isPossible(shot)) return;
  room.players.get(userId)!.missed = 0;
  throwWeight(room, shot, false);
}

// Otto throws in its own turn, and for a player who has left or whose time ran out
function ottoThrows(room: Room) {
  const { table } = room;
  const player = inTurn(room);
  if (player) player.missed += 1;
  room.thinking = table.index;
  chooseShot(table.stones, table.team, WEIGHTS * 2 - table.stones.length, player ? 'easy' : room.settings.level)
    .then(shot => {
      // The game may have ended or stopped meanwhile. After a pause Otto thinks again.
      if (rooms.get(room.code) !== room || room.table !== table || room.thinking !== table.index) return;
      room.thinking = null;
      if (isRunning(room) && !room.paused) throwWeight(room, shot, true);
    })
    .catch(err => { room.thinking = null; logger.error({ err }, 'Otto could not throw in shuffleboard'); });
}

function throwWeight(room: Room, shot: Shot, byOtto: boolean) {
  const { table, tally, settings } = room;
  const { index, team } = table;
  const { stones, knocked, hanger } = play(table.stones, team, shot);
  tally[team].knocked += knocked;
  if (hanger !== null) tally[stones[hanger]!.team].hangers += 1;

  const thrown: Thrown = { index, team, shot, byOtto, stones, round: null, next: null };
  const last = stones.length === WEIGHTS * 2;
  let over = false;
  if (!last) room.table = { ...table, index: index + 1, team: other(team), stones };
  else {
    const { team: scorer, points } = count(stones);
    const score: [number, number] = [...table.score];
    if (scorer !== null) {
      score[scorer] += points;
      tally[scorer].best = Math.max(tally[scorer].best, points);
    }
    over = Math.max(...score) >= settings.target;
    // Whoever scores begins the next round. If nobody does, the last weight goes to the other side.
    const first = scorer ?? other(table.first);
    thrown.round = { team: scorer, points };
    room.table = { index: index + 1, round: table.round + (over ? 0 : 1), first, team: first, stones: over ? stones : [], score };
  }
  thrown.next = over ? null : room.table;
  roomEmit(room, 'sb:thrown', thrown);
  if (over) finishGame(room);
  else openTurn(room);
}

// ---------- The end ----------
function finishGame(room: Room) {
  clock.stop(room);
  room.phase = 'over';
  room.turn = null;
  const { score, round } = room.table;
  const winner: Team = score[0] > score[1] ? 0 : 1;
  const over: ShuffleboardResult = { winner, score, rounds: round, tally: room.tally };
  room.lastOver = over;
  countUsage(`shuffleboard_finished_${room.playKind ?? 'solo'}`);
  broadcastRoom(room);
  roomEmit(room, 'sb:over', over);

  saveGame(
    { roomCode: room.code, target: room.settings.target, solo: room.solo, level: room.solo ? room.settings.level : null, winnerId: room.teams[winner], rounds: round },
    room.teams.flatMap((userId, team) => {
      const { best, knocked, hangers } = room.tally[team as Team];
      return userId === null ? [] : [{ userId, points: score[team as Team], best, knocked, hangers, placement: team === winner ? 1 : 2 }];
    }),
  ).catch(err => logger.error({ err }, 'saving the shuffleboard game failed'));
}

export function backToLobby(room: Room) {
  clock.stop(room);
  forgetAbsentPlayers(room);
  Object.assign(room, { phase: 'lobby', turn: null, thinking: null, lastOver: null });
  broadcastRoom(room);
}
