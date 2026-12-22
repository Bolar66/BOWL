import { randomBytes } from 'crypto';
import type { Namespace } from 'socket.io';
import { pool } from '../../db/pool';
import { generateRoomCode } from '../../utils/roomCode';
import { keepRooms } from '../savedRooms';
import { clock } from './clock';
import type { FlagPlayKind } from '../../usage/counters';
import type { ChatMessage } from '../../utils/chat';
import { connectedPlayers, type RoomWithClock } from '../clock';
import { DEFAULT_EXTRAS, DEFAULT_HINTS, countryByCode, type Correctness, type Question, type QuizLevel } from './quiz';
import { COUNTRIES } from './countries';
import {
  CHOICE_SECONDS, COUNT_OPTIONS, EXTRAS, HINT_OPTIONS, MAX_PLAYERS, QUIZ_LEVELS, WRITE_SECONDS, isQuizLevel, type QuizSettings,
} from '../../../../shared/flags';

export { MAX_PLAYERS, isQuizLevel };

// Flag quiz: room state in memory, settings, flag image tokens, and what is sent to the players (room
// details, and the question without the correct answer).

// The settings type is shared with the user interface (shared/flags.ts)
export type Settings = QuizSettings;

export interface Answer {
  correctness: Correctness;
  points: number;
  elapsedMs: number;
  label: string;
  // The streak bonus is part of the points; it is told separately at the reveal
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
  // Results per question for the summary at the end
  results: (Answer | null)[];
  usedHints: Set<string>;
  streak: number;
}

export type Phase = 'lobby' | 'starting' | 'question' | 'reveal' | 'over';
// What can be waited for
export type Step = 'nextQuestion' | 'revealQuestion';

export interface Room extends RoomWithClock<Step> {
  code: string;
  hostId: number;
  solo: boolean;
  settings: Settings;
  phase: Phase;
  players: Map<number, Player>;
  questions: Question[];
  index: number;
  questionStartedAt: number;
  // Random tokens for the flag images: the image address does not reveal the country
  images: { flag?: string; options?: string[] };
  answers: Map<number, Answer>;
  chat: ChatMessage[];
  lastReveal: object | null;
  lastOver: object | null;
  emptySince: number | null;
  // Practice: only the given flags are played and the result is not saved
  practice: string[] | null;
  // Who the game was started with, for the anonymous usage totals (usage/counters.ts)
  playKind?: FlagPlayKind;
}

export const MAX_PRACTICE = 20;
export const STREAK_STEP = 10;
export const MAX_STREAK_BONUS = 50;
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

// Every message has the time when it was sent, so that the browser knows if it was held up on the way
export function roomEmit(room: Room, event: string, data?: object | null) {
  ns?.to(room.code).emit(event, { ...data, at: Date.now() });
}

// ---------- Flag images ----------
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

// ---------- Helpers ----------
export function defaultSettings(level: QuizLevel = 'tourist'): Settings {
  return { level, count: 10, hints: DEFAULT_HINTS[level], extras: [...DEFAULT_EXTRAS[level]], choiceSeconds: 10, writeSeconds: 20 };
}

// Only values from the allowed lists are accepted; anything else (wrong type, unknown value) is ignored
const pick = <T>(allowed: readonly T[], value: unknown, fallback: T): T =>
  allowed.includes(value as T) ? value as T : fallback;

export function sanitizeSettings(input: unknown, current: Settings): Settings {
  const s = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const level = pick(QUIZ_LEVELS, s.level, current.level);
  const levelChanged = level !== current.level;
  const extras = s.extras;
  return {
    level,
    count: pick(COUNT_OPTIONS, s.count, current.count),
    // Changing the level restores that level's default hints and extras, unless they were given at the same
    // time
    hints: pick(HINT_OPTIONS, s.hints, levelChanged ? DEFAULT_HINTS[level] : current.hints),
    extras: Array.isArray(extras)
      ? EXTRAS.filter(e => extras.includes(e))
      : levelChanged ? [...DEFAULT_EXTRAS[level]] : current.extras,
    choiceSeconds: pick(CHOICE_SECONDS, s.choiceSeconds, current.choiceSeconds),
    writeSeconds: pick(WRITE_SECONDS, s.writeSeconds, current.writeSeconds),
  };
}

export const isRunning = (room: Room) => room.phase === 'starting' || room.phase === 'question' || room.phase === 'reveal';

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
      ? q.options!.map(code => ({ label: countryByCode(code).en }))
      : q.kind === 'flagChoice'
        ? room.images.options!.map(token => ({ image: `/api/flags/img/${token}` }))
        : null,
    // "Pick the flag" and "true or false" show the country's name
    name: q.kind === 'flagChoice' ? countryByCode(q.code).en : q.kind === 'trueFalse' ? countryByCode(q.claim!).en : null,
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

// Over a restart of the server. The addresses of the flags in the present question work also after it.
keepRooms('flags', {
  version: 1,
  freeze: () => {
    const frozen = [...rooms.values()].filter(room => connectedPlayers(room).length > 0).map(room => {
      const state = clock.freeze(room);
      const text = JSON.stringify([room.images, room.lastReveal, room.lastOver]);
      return { code: room.code, state: { room: state, images: new Map([...imageTokens].filter(([token]) => text.includes(token))) } };
    });
    rooms.clear();
    return frozen;
  },
  revive: ({ room, images }: { room: Room; images: typeof imageTokens }) => {
    for (const [token, entry] of images) imageTokens.set(token, entry);
    room.emptySince = Date.now();
    rooms.set(room.code, room);
    clock.wait(room);
  },
});

export function ensureHost(room: Room) {
  // After a restart the host is still expected back
  if (room.players.get(room.hostId)?.sockets.size || room.expected?.has(room.hostId)) return;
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
