import type { Namespace } from 'socket.io';
import type { Avatar } from '../../db/avatars';
import type { ChatMessage } from '../../utils/chat';
import { MAX_PLAYERS, STARTING_HEARTS, leadersAtTarget, type LobbySettings, type Mode, type Speed } from './rules';
import type { KpslPlayKind } from '../../usage/counters';
import { logger } from '../../utils/logger';
import { goOnInMs } from '../goOn';

// Rock-paper-scissors: room state in memory. Each room is one object, and cleaning up a room is one delete
// from the map (timers are stopped first).

// The bots have no picture of their own
export interface RoomPlayer extends Partial<Avatar> {
  // The open connections: one for each tab and device. The player is here until the last one closes.
  sockets: Set<string>;
  userId: number;
  username: string;
  isHost: boolean;
  wasHost: boolean;
  isConnected: boolean;
  isBot: boolean;
}

export interface SymbolStat { count: number; wins: number; losses: number; draws: number; }
export type ReadyReason = 'game-start' | 'round-gap' | 'manual-pause';
export interface RevealResult { username: string; symbol: string | null; dnf: boolean; }

export interface KpslRoom {
  code: string;
  // The creator of the room is always the host when they come back
  creatorId?: number;
  players: RoomPlayer[];
  lobbySettings?: LobbySettings;

  // Settings of the current game (game:start / game:replay)
  gameId?: number;
  started: boolean;
  mode?: Mode;
  winsRequired?: number;
  speed?: Speed;
  roundGapSeconds?: number;
  firstRoundSeconds?: number;
  laterRoundSeconds?: number;
  // Who the game was started with, for the anonymous usage totals (usage/counters.ts)
  playKind?: KpslPlayKind;
  // The people whose game this is: they were here when it started, or came back to it. The result is saved for them, and not
  // for somebody who left an earlier game and whose place a bot has.
  participants: Set<number>;

  // State of the round. currentRound = -1 between rounds.
  currentRound?: number;
  lastCompletedRound?: number;
  picks: Record<number, string>;
  wins: Record<number, number>;
  hearts: Record<number, number>;
  // Players who sit out the round: they ran out of hearts, or it is a deciding round between others
  dnf: Set<number>;
  symbolStats: Record<number, Record<string, SymbolStat>>;
  roundPaused: boolean;
  pendingNextRound?: number;
  roundEndsAt?: number;
  // Everyone has picked: the timer has already been shortened
  spedUp: boolean;

  // Ready check (start of the game, the break between rounds at a relaxed pace, a pause)
  awaitingReady: boolean;
  readyPlayers: Set<number>;
  // When the last player said to be ready, and the players without whom the others have gone on (games/goOn.ts)
  readyAt?: number;
  away?: Set<number>;
  readyReason?: ReadyReason;
  pausedByName?: string;

  // Kept so that the full game state can be sent to a player who rejoins (e.g. after a page reload)
  lastReveal?: { results: RevealResult[]; winners: string[]; isDraw: boolean };
  // undefined = the game has not ended; null = it ended without a winner
  gameOverWinner?: string | null;
  // Why the game ended early: the others left, or neither player was picking any more
  gameOverReason?: GameOverReason;
  // Hidden surprise: the winner of the game can set it off once per game
  easterEggUsed: boolean;
  // Full games won in this room (added up over "play again" games)
  matchWins: Record<number, number>;
  chat: ChatMessage[];

  timers: {
    round?: NodeJS.Timeout;
    nextRound?: NodeJS.Timeout;
    disconnect: Record<number, NodeJS.Timeout>;
    pauseGrace: Record<number, NodeJS.Timeout>;
    botPicks: NodeJS.Timeout[];
  };
}

const rooms = new Map<string, KpslRoom>();
let ns: Namespace | null = null;

export function setNamespace(namespace: Namespace) {
  ns = namespace;
}

// Every message has the time when it was sent, so that the browser knows if it was held up on the way
export function emitToRoom(room: KpslRoom, event: string, data?: object) {
  ns?.to(room.code).emit(event, { ...data, at: Date.now() });
}

// What the players see of each other. The rest of a player is for the server only, such as the id of the connection.
export function publicPlayers(room: KpslRoom) {
  return room.players.map(({ userId, username, isHost, isConnected, isBot, avatarEmoji, avatarColor, avatarImage, puppet }) => ({
    userId, username, isHost, isConnected, isBot, avatarEmoji, avatarColor, avatarImage, puppet,
  }));
}

export function broadcastPlayers(room: KpslRoom) {
  emitToRoom(room, 'room:players', { players: publicPlayers(room) });
}

export function getRoom(code: string): KpslRoom | undefined {
  return rooms.get(code);
}

export function allRooms(): IterableIterator<KpslRoom> {
  return rooms.values();
}

// A timer may fire after the room is gone (or for a new room with the same code): then nothing is done
export function isLive(room: KpslRoom): boolean {
  return rooms.get(room.code) === room;
}

export function createRoom(code: string, creatorId?: number): KpslRoom {
  const room: KpslRoom = {
    code, creatorId, players: [], started: false, participants: new Set(),
    picks: {}, wins: {}, hearts: {}, dnf: new Set(), symbolStats: {}, roundPaused: false, spedUp: false,
    awaitingReady: false, readyPlayers: new Set(), easterEggUsed: false, matchWins: {}, chat: [],
    timers: { disconnect: {}, pauseGrace: {}, botPicks: [] },
  };
  rooms.set(code, room);
  return room;
}

// A room that the previous server saved
export function addRoom(state: Omit<KpslRoom, 'timers'>): KpslRoom {
  const players = state.players.map(p => ({ ...p, sockets: new Set<string>() }));
  const room: KpslRoom = { ...state, players, participants: state.participants ?? new Set(peopleIn(state)), timers: { disconnect: {}, pauseGrace: {}, botPicks: [] } };
  rooms.set(room.code, room);
  // A bot that is added later must not get the number of a bot that is already here
  nextBotUserId = Math.min(nextBotUserId, ...room.players.map(p => p.userId - 1));
  return room;
}

// The players who are here themselves. A bot that has taken the place of a player is not one of them.
export const peopleIn = (room: Pick<KpslRoom, 'players'>) => room.players.filter(p => !p.isBot).map(p => p.userId);

export function clearBotPicks(room: KpslRoom) {
  room.timers.botPicks.forEach(t => clearTimeout(t));
  room.timers.botPicks = [];
}

export function cleanupRoom(room: KpslRoom) {
  clearTimeout(room.timers.round);
  clearTimeout(room.timers.nextRound);
  Object.values(room.timers.disconnect).forEach(t => clearTimeout(t));
  Object.values(room.timers.pauseGrace).forEach(t => clearTimeout(t));
  clearBotPicks(room);
  if (isLive(room)) rooms.delete(room.code);
  logger.info({ room: room.code }, 'room cleaned up');
}

// Returns the reason why the user cannot join the room, null if they can, or undefined if the room is not in
// memory (the decision is then made from the database)
export function getRoomJoinError(roomCode: string, userId: number): string | null | undefined {
  const room = rooms.get(roomCode);
  if (!room) return undefined;
  if (room.players.some(p => p.userId === userId)) return null;
  if (room.started) return 'The game is already running. Wait until it ends.';
  if (room.players.length >= MAX_PLAYERS) return 'The room is full';
  return null;
}

// Added bots get a negative id, which tells them apart from real users
const BOT_NAMES = ['Robo-Ron', 'Bit-Betty', 'Sue-3000', 'Turbo-Ted'];
let nextBotUserId = -1;

function freeBotName(room: KpslRoom): string {
  const taken = new Set(room.players.map(p => p.username));
  return BOT_NAMES.find(n => !taken.has(n)) ?? `Bot ${room.players.length + 1}`;
}

// The hearts, wins and picks on the screen are found by name. If a person with the name of a bot joins, the bot gets another.
export function renameBotLike(room: KpslRoom, person: RoomPlayer) {
  const bot = room.players.find(p => p !== person && p.isBot && p.username === person.username);
  if (bot) bot.username = freeBotName(room);
}

export function addBot(room: KpslRoom): RoomPlayer {
  const name = freeBotName(room);
  // Bots are not "connected", so the room is cleaned up when the last person leaves
  const bot: RoomPlayer = {
    sockets: new Set(), userId: nextBotUserId--, username: name,
    isHost: false, wasHost: false, isConnected: false, isBot: true,
  };
  room.players.push(bot);
  return bot;
}

export function hasConnectedPlayers(room: KpslRoom): boolean {
  return room.players.some(p => p.isConnected);
}

// The game stands still until these players have come back
export function waitingNames(room: KpslRoom): string[] {
  return room.players.filter(p => !p.isConnected && !p.isBot).map(p => p.username);
}

export function heartsSnapshot(room: KpslRoom) {
  return room.players.map(p => ({ username: p.username, hearts: room.hearts[p.userId] ?? STARTING_HEARTS }));
}

export function winsSnapshot(room: KpslRoom) {
  return room.players.map(p => ({ username: p.username, wins: room.wins[p.userId] || 0 }));
}

// The players of a deciding round: they reached the win target together. Empty when the game is not in one.
export function deciderIds(room: KpslRoom): number[] {
  const leaders = leadersAtTarget(room.players, room.wins, room.winsRequired || 3);
  return leaders.length > 1 ? leaders : [];
}

export function deciderNames(room: KpslRoom): string[] {
  const ids = deciderIds(room);
  return room.players.filter(p => ids.includes(p.userId)).map(p => p.username);
}

export function addMatchWin(room: KpslRoom, userId: number | undefined) {
  if (userId === undefined) return;
  room.matchWins[userId] = (room.matchWins[userId] || 0) + 1;
}

export function matchWinsSnapshot(room: KpslRoom) {
  return Object.entries(room.matchWins).map(([userId, wins]) => ({ userId: Number(userId), wins }));
}

export function getRoundDuration(room: KpslRoom, roundNumber: number): number {
  if (roundNumber === 1) return room.firstRoundSeconds || 15;
  return room.laterRoundSeconds || 8;
}

function readyNames(room: KpslRoom) {
  return room.players.filter(p => room.readyPlayers.has(p.userId)).map(p => p.username);
}

// Whose readiness is waited for: not bots, and not players who are away
export const waitingState = (room: KpslRoom) => ({
  waitedFor: room.players.filter(p => p.isConnected && !p.isBot && !room.away?.has(p.userId)).map(p => p.userId),
  ready: room.readyPlayers,
  readyAt: room.readyAt,
});

// The ready check as the players see it
export function readyInfo(room: KpslRoom) {
  return { readyNames: readyNames(room), total: room.players.length, goOnInMs: goOnInMs(waitingState(room)) };
}

// The full state of the game for a player who joins, so that a page reload or a lost connection does not
// leave them in the wrong view.
export type GameOverReason = 'forfeit' | 'inactive';

export function roomStateFor(room: KpslRoom, userId: number) {
  const players = room.players;
  const round = room.currentRound;
  const roundActive = !!round && round !== -1;
  const picks = room.picks;
  const inProgress = room.started;
  const remainingMs = Math.max((room.roundEndsAt || Date.now()) - Date.now(), 0);

  return {
    mode: room.mode || 'classic',
    winsRequired: room.winsRequired || 3,
    roundNumber: roundActive ? round : (inProgress || room.gameOverWinner !== undefined) ? (room.lastCompletedRound ?? null) : null,
    roundActive,
    duration: roundActive ? getRoundDuration(room, round) : null,
    remainingSeconds: roundActive && !room.roundPaused ? Math.max(Math.ceil(remainingMs / 1000), 1) : null,
    remainingMs: roundActive && !room.roundPaused ? remainingMs : null,
    myPick: roundActive ? (picks[userId] ?? null) : null,
    pickCount: roundActive ? {
      picked: Object.keys(picks).length,
      total: players.filter(p => !room.dnf.has(p.userId)).length,
      pickedNames: players.filter(p => picks[p.userId] !== undefined).map(p => p.username),
    } : null,
    reveal: !roundActive ? (room.lastReveal ?? null) : null,
    wins: winsSnapshot(room),
    hearts: heartsSnapshot(room),
    dnf: players.filter(p => room.dnf.has(p.userId)).map(p => p.username),
    decider: inProgress ? deciderNames(room) : [],
    ready: room.awaitingReady ? {
      reason: room.readyReason,
      ...readyInfo(room),
      pausedByName: room.pausedByName ?? null,
    } : null,
    waitingFor: waitingNames(room),
    gameOverWinner: !inProgress ? (room.gameOverWinner ?? null) : null,
    gameOver: !inProgress && room.gameOverWinner !== undefined,
    gameOverReason: !inProgress ? (room.gameOverReason ?? null) : null,
    settings: room.lobbySettings ?? null,
    matchWins: matchWinsSnapshot(room),
    chat: room.chat,
  };
}
