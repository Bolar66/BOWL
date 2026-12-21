import type { Namespace } from 'socket.io';
import type { ChatMessage } from '../../utils/chat';
import { MAX_PLAYERS, STARTING_HEARTS, type LobbySettings, type Mode, type Speed } from './rules';
import type { KpslPlayKind } from '../../usage/counters';
import { logger } from '../../utils/logger';

// Kivi-paperi-sakset: huoneiden tila muistissa. Jokainen huone on yksi olio; huoneen
// siivous on yksi poisto kartasta (ajastimet pysäytetään ensin).

export interface RoomPlayer {
  socketId: string;
  userId: number;
  username: string;
  isHost: boolean;
  wasHost: boolean;
  isConnected: boolean;
  isBot: boolean;
  avatarEmoji?: string | null;
  avatarColor?: string | null;
  avatarImage?: string | null;
}

export interface SymbolStat { count: number; wins: number; losses: number; draws: number; }
export type ReadyReason = 'game-start' | 'round-gap' | 'manual-pause';
export interface RevealResult { username: string; symbol: string | null; dnf: boolean; }

export interface KpslRoom {
  code: string;
  // Huoneen luoja on aina host palatessaan
  creatorId?: number;
  players: RoomPlayer[];
  lobbySettings?: LobbySettings;

  // Käynnissä olevan pelin asetukset (game:start / game:replay)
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

  // Kierroksen tila. currentRound = -1 kierrosten välissä.
  currentRound?: number;
  lastCompletedRound?: number;
  picks: Record<number, string>;
  wins: Record<number, number>;
  hearts: Record<number, number>;
  // Sydämensä menettäneet ovat kierroksen sivussa (did not finish)
  dnf: Set<number>;
  symbolStats: Record<number, Record<string, SymbolStat>>;
  roundPaused: boolean;
  pendingNextRound?: number;
  roundEndsAt?: number;
  // Kaikki valitsivat: ajastin on jo lyhennetty
  spedUp: boolean;

  // Valmiustarkistus (pelin alku, rauhallisen tahdin kierrosväli, tauko)
  awaitingReady: boolean;
  readyPlayers: Set<number>;
  readyReason?: ReadyReason;
  pausedByName?: string;

  // Tallessa, jotta uudelleen liittyvälle (esim. sivun päivitys) voidaan lähettää koko pelin tila
  lastReveal?: { results: RevealResult[]; winners: string[]; isDraw: boolean };
  // undefined = peli ei ole päättynyt; null = päättyi ilman voittajaa
  gameOverWinner?: string | null;
  // Miksi peli päättyi ennen aikojaan: muut poistuivat, tai kumpikaan ei enää valinnut
  gameOverReason?: GameOverReason;
  // Piilotettu yllätys: pelin voittaja voi laukaista sen kerran per peli
  easterEggUsed: boolean;
  // Kokonaisten pelien voitot samassa huoneessa ("Pelaa uudestaan" -kierrokset yhteen laskettuna)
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

export function emitToRoom(room: KpslRoom, event: string, data?: unknown) {
  ns?.to(room.code).emit(event, data);
}

export function getRoom(code: string): KpslRoom | undefined {
  return rooms.get(code);
}

export function allRooms(): IterableIterator<KpslRoom> {
  return rooms.values();
}

// Ajastin voi laueta huoneen jo poistuttua (tai saman koodin uudelle huoneelle): silloin ei tehdä mitään
export function isLive(room: KpslRoom): boolean {
  return rooms.get(room.code) === room;
}

export function createRoom(code: string, creatorId: number): KpslRoom {
  const room: KpslRoom = {
    code, creatorId, players: [], started: false,
    picks: {}, wins: {}, hearts: {}, dnf: new Set(), symbolStats: {}, roundPaused: false, spedUp: false,
    awaitingReady: false, readyPlayers: new Set(), easterEggUsed: false, matchWins: {}, chat: [],
    timers: { disconnect: {}, pauseGrace: {}, botPicks: [] },
  };
  rooms.set(code, room);
  return room;
}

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
  logger.info({ room: room.code }, 'huone siivottu');
}

// Palauttaa syyn miksi käyttäjä ei voi liittyä huoneeseen, null jos voi,
// tai undefined jos huone ei ole muistissa (silloin päätös tehdään tietokannan perusteella)
export function getRoomJoinError(roomCode: string, userId: number): string | null | undefined {
  const room = rooms.get(roomCode);
  if (!room) return undefined;
  if (room.players.some(p => p.userId === userId)) return null;
  if (room.started) return 'Peli on jo käynnissä — odota että se päättyy';
  if (room.players.length >= MAX_PLAYERS) return 'Huone on täynnä';
  return null;
}

// Lisätyt botit saavat negatiivisen id:n, jolla ne erottaa oikeista käyttäjistä
const BOT_NAMES = ['Robo-Kalle', 'Bitti-Liisa', 'Sirpa-3000', 'Turbo-Teppo'];
let nextBotUserId = -1;

export function addBot(room: KpslRoom): RoomPlayer {
  const takenNames = new Set(room.players.map(p => p.username));
  const name = BOT_NAMES.find(n => !takenNames.has(n)) ?? `Botti ${room.players.length + 1}`;
  // Botit eivät ole "yhdistettyjä", jotta huone siivotaan kun viimeinen ihminen lähtee
  const bot: RoomPlayer = {
    socketId: '', userId: nextBotUserId--, username: name,
    isHost: false, wasHost: false, isConnected: false, isBot: true,
  };
  room.players.push(bot);
  return bot;
}

export function hasConnectedPlayers(room: KpslRoom): boolean {
  return room.players.some(p => p.isConnected);
}

export function anyPlayerWaiting(room: KpslRoom): boolean {
  return room.players.some(p => !p.isConnected && !p.isBot);
}

export function heartsSnapshot(room: KpslRoom) {
  return room.players.map(p => ({ username: p.username, hearts: room.hearts[p.userId] ?? STARTING_HEARTS }));
}

export function winsSnapshot(room: KpslRoom) {
  return room.players.map(p => ({ username: p.username, wins: room.wins[p.userId] || 0 }));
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

export function readyNames(room: KpslRoom, players: RoomPlayer[] = room.players) {
  return players.filter(p => room.readyPlayers.has(p.userId)).map(p => p.username);
}

// Liittyvälle pelaajalle koko pelin nykytila, jotta sivun päivitys tai yhteyden
// katkeaminen ei pudota häntä väärään näkymään.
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
    ready: room.awaitingReady ? {
      reason: room.readyReason,
      readyNames: readyNames(room),
      total: players.length,
      pausedByName: room.pausedByName ?? null,
    } : null,
    gameOverWinner: !inProgress ? (room.gameOverWinner ?? null) : null,
    gameOver: !inProgress && room.gameOverWinner !== undefined,
    gameOverReason: !inProgress ? (room.gameOverReason ?? null) : null,
    settings: room.lobbySettings ?? null,
    matchWins: matchWinsSnapshot(room),
    chat: room.chat,
  };
}
