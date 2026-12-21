import { randomBytes } from 'crypto';
import type { Namespace } from 'socket.io';
import { pool } from '../../db/pool';
import { generateRoomCode } from '../../utils/roomCode';
import type { ChatMessage } from '../../utils/chat';
import { DEFAULT_EXTRAS, DEFAULT_HINTS, countryByCode, type Correctness, type Extra, type Question, type QuizLevel } from './quiz';
import { COUNTRIES } from './countries';

// Lippuvisa: huoneiden tila muistissa, asetukset, lippukuvien tunnisteet ja pelaajille
// lähtevät näkymät (huoneen tiedot ja kysymys ilman oikeaa vastausta).

export interface Settings {
  level: QuizLevel;
  count: number;
  hints: number;
  extras: Extra[];
  choiceSeconds: number;
  writeSeconds: number;
}

export interface Answer {
  correctness: Correctness;
  points: number;
  elapsedMs: number;
  label: string;
  // Putkibonus sisältyy pisteisiin; kerrotaan erikseen paljastuksessa
  streakBonus?: number;
  streak?: number;
}

export interface Player {
  userId: number;
  username: string;
  avatarEmoji: string | null;
  avatarColor: string | null;
  avatarImage: string | null;
  sockets: Set<string>;
  score: number;
  correct: number;
  half: number;
  answered: number;
  answerMs: number;
  hintsLeft: number;
  // Kysymyskohtaiset tulokset pelin lopun koostetta varten
  results: (Answer | null)[];
  usedHints: Set<string>;
  streak: number;
}

export type Phase = 'lobby' | 'starting' | 'question' | 'reveal' | 'over';

export interface Room {
  code: string;
  hostId: number;
  solo: boolean;
  settings: Settings;
  phase: Phase;
  players: Map<number, Player>;
  questions: Question[];
  index: number;
  questionStartedAt: number;
  // Lippukuvien satunnaiset tunnisteet: kuvan osoite ei paljasta maata
  images: { flag?: string; options?: string[] };
  answers: Map<number, Answer>;
  timer?: NodeJS.Timeout;
  chat: ChatMessage[];
  lastReveal: unknown;
  lastOver: unknown;
  emptySince: number | null;
  // Seuraava ajastettu siirtymä; tauko pysäyttää sen ja jatkaa jäljellä olevalla ajalla
  scheduled: { fn: () => void; dueAt: number } | null;
  paused: { byName: string; ready: Set<number>; at: number; remainingMs: number } | null;
  // Harjoitus: pelataan vain annetut liput, eikä tulosta tallenneta
  practice: string[] | null;
}

export const LEVELS: QuizLevel[] = ['tourist', 'backpacker', 'globetrotter', 'lottery'];
export const isQuizLevel = (value: unknown): value is QuizLevel => LEVELS.includes(value as QuizLevel);
export const EXTRAS: Extra[] = ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse'];
const COUNTS = [10, 15, 20];
const HINT_COUNTS = [0, 1, 3, 5];
const CHOICE_SECONDS = [5, 10, 15];
const WRITE_SECONDS = [10, 20, 30];
export const MAX_PRACTICE = 20;
export const STREAK_STEP = 10;
export const MAX_STREAK_BONUS = 50;
export const MAX_PLAYERS = 8;
export const REVEAL_MS = 3500;
export const SOLO_REVEAL_MS = 2200;
export const FIRST_QUESTION_DELAY_MS = 2500;
const EMPTY_ROOM_TTL_MS = 2 * 60 * 1000;
const IMAGE_TTL_MS = 3 * 60 * 60 * 1000;

export const rooms = new Map<string, Room>();
export const VALID_CODES = new Set(COUNTRIES.map(c => c.code));
const imageTokens = new Map<string, { code: string; expires: number }>();
let ns: Namespace | null = null;

export function setNamespace(namespace: Namespace) {
  ns = namespace;
}

export function roomEmit(room: Room, event: string, data?: unknown) {
  ns?.to(room.code).emit(event, data);
}

// ---------- Lippukuvat ----------
export function imageToken(code: string): string {
  const token = randomBytes(12).toString('hex');
  imageTokens.set(token, { code, expires: Date.now() + IMAGE_TTL_MS });
  return token;
}

export function resolveImageToken(token: string): string | null {
  const entry = imageTokens.get(token);
  if (!entry || entry.expires < Date.now()) return null;
  return entry.code;
}

setInterval(() => {
  const now = Date.now();
  for (const [token, entry] of imageTokens) if (entry.expires < now) imageTokens.delete(token);
  for (const room of rooms.values()) {
    if (room.emptySince && now - room.emptySince > EMPTY_ROOM_TTL_MS) destroyRoom(room);
  }
}, 60 * 1000).unref();

// ---------- Apufunktiot ----------
export function defaultSettings(level: QuizLevel = 'tourist'): Settings {
  return { level, count: 10, hints: DEFAULT_HINTS[level], extras: [...DEFAULT_EXTRAS[level]], choiceSeconds: 10, writeSeconds: 20 };
}

// Hyväksytään vain sallittujen listojen arvot; kaikki muu (väärä tyyppi, tuntematon arvo) jätetään huomiotta
const pick = <T>(allowed: readonly T[], value: unknown, fallback: T): T =>
  allowed.includes(value as T) ? value as T : fallback;

export function sanitizeSettings(input: unknown, current: Settings): Settings {
  const s = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const level = pick(LEVELS, s.level, current.level);
  const levelChanged = level !== current.level;
  const extras = s.extras;
  return {
    level,
    count: pick(COUNTS, s.count, current.count),
    // Tason vaihto palauttaa tason oletusvinkit ja -lisätavat, ellei niitä annettu samalla
    hints: pick(HINT_COUNTS, s.hints, levelChanged ? DEFAULT_HINTS[level] : current.hints),
    extras: Array.isArray(extras)
      ? EXTRAS.filter(e => extras.includes(e))
      : levelChanged ? [...DEFAULT_EXTRAS[level]] : current.extras,
    choiceSeconds: pick(CHOICE_SECONDS, s.choiceSeconds, current.choiceSeconds),
    writeSeconds: pick(WRITE_SECONDS, s.writeSeconds, current.writeSeconds),
  };
}

export function connectedPlayers(room: Room) {
  return [...room.players.values()].filter(p => p.sockets.size > 0);
}

export function publicPlayers(room: Room) {
  return [...room.players.values()].map(p => ({
    userId: p.userId,
    username: p.username,
    avatarEmoji: p.avatarEmoji,
    avatarColor: p.avatarColor,
    avatarImage: p.avatarImage,
    connected: p.sockets.size > 0,
    score: p.score,
    answered: room.phase === 'question' && room.answers.has(p.userId),
  }));
}

function pauseInfo(room: Room) {
  if (!room.paused) return null;
  return { byName: room.paused.byName, ready: [...room.paused.ready], total: connectedPlayers(room).length };
}

export function roomInfo(room: Room) {
  return {
    roomCode: room.code, hostId: room.hostId, solo: room.solo, phase: room.phase, settings: room.settings,
    players: publicPlayers(room), paused: pauseInfo(room), practice: room.practice?.length ?? null,
  };
}

export function broadcastRoom(room: Room) {
  roomEmit(room, 'fq:room', roomInfo(room));
}

export function publicQuestion(room: Room) {
  const q = room.questions[room.index];
  if (!q) return null;
  const elapsed = Date.now() - room.questionStartedAt;
  return {
    index: room.index,
    total: room.questions.length,
    kind: q.kind,
    display: q.display,
    image: room.images.flag ? `/api/flags/img/${room.images.flag}` : null,
    options: q.kind === 'choice'
      ? q.options!.map(code => ({ label: countryByCode(code).fi }))
      : q.kind === 'flagChoice'
        ? room.images.options!.map(token => ({ image: `/api/flags/img/${token}` }))
        : null,
    // "Valitse lippu" ja "totta vai tarua" näyttävät maan nimen
    name: q.kind === 'flagChoice' ? countryByCode(q.code).fi : q.kind === 'trueFalse' ? countryByCode(q.claim!).fi : null,
    timeMs: q.timeMs,
    remainingMs: Math.max(0, q.timeMs - elapsed),
  };
}

export function playerSockets(room: Room, userId: number) {
  return [...(room.players.get(userId)?.sockets ?? [])];
}

export function destroyRoom(room: Room) {
  clearTimeout(room.timer);
  rooms.delete(room.code);
}

export function ensureHost(room: Room) {
  if (room.players.get(room.hostId)?.sockets.size) return;
  const next = connectedPlayers(room)[0];
  if (next) room.hostId = next.userId;
}

export async function getAvatar(userId: number) {
  const result = await pool.query('SELECT avatar_emoji, avatar_color, avatar_image FROM users WHERE id = $1', [userId]);
  const row = result.rows[0] ?? {};
  return { avatarEmoji: row.avatar_emoji ?? null, avatarColor: row.avatar_color ?? null, avatarImage: row.avatar_image ?? null };
}

export async function createRoom(hostId: number, solo: boolean, level: QuizLevel, practice: string[] | null): Promise<Room> {
  let code = generateRoomCode();
  for (let i = 0; i < 20; i++) {
    const taken = rooms.has(code)
      || (await pool.query("SELECT 1 FROM games WHERE room_code = $1 AND status <> 'finished'", [code])).rowCount;
    if (!taken) break;
    code = generateRoomCode();
  }
  const room: Room = {
    code, hostId, solo, settings: defaultSettings(level), phase: 'lobby', players: new Map(), questions: [], index: -1,
    questionStartedAt: 0, images: {}, answers: new Map(), chat: [], lastReveal: null, lastOver: null, emptySince: Date.now(),
    scheduled: null, paused: null, practice,
  };
  if (practice) room.settings.count = practice.length;
  rooms.set(code, room);
  return room;
}
