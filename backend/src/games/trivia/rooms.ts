import type { Namespace } from 'socket.io';
import type { Avatar } from '../../db/avatars';
import { generateRoomCode } from '../../utils/roomCode';
import { keepRooms } from '../savedRooms';
import { clock } from './clock';
import type { TriviaPlayKind } from '../../usage/counters';
import type { ChatMessage } from '../../utils/chat';
import {
  countsOf, TOPICS, TRIVIA_COUNTS, TRIVIA_MAX_PLAYERS, type OpeningKind, type QuestionKind, type Topic, type TriviaSettings,
} from '../../../../shared/trivia';
import { connectedPlayers, type RoomWithClock } from '../clock';
import type { TriviaQuestion } from './questions';
import type { EarnedChip } from './chips';
import type { GivenAnswer, Result } from './kinds';
import type { Placed } from './opening';
import { emptyPots, type PotResult, type Pots, type SecretChip } from './pots';
import type { Seen } from './rules';
import type { PastGame } from './stories';
import type { Table } from './ten/table';
import { TIMING } from './timing';
import { turnsToCome } from './turns';

export const MAX_PLAYERS = TRIVIA_MAX_PLAYERS;

// Trivia quiz: room state in memory, and what is sent to the players. The correct answer leaves the server only
// at the reveal.

export interface Player extends Avatar {
  userId: number;
  username: string;
  sockets: Set<string>;
  score: number;
  // Completely right answers
  correct: number;
  // How many times this player's guess was the closest
  closest: number;
  answered: number;
  answerMs: number;
  // Completely right answers in a row, and the boost that they gave for an own turn
  streak: number;
  boost: number;
  // The secret chips that are still in the player's hand
  secrets: readonly number[];
}

// ten = a table of Ten Bowls, from its question to its end
export type Phase = 'lobby' | 'starting' | 'opening' | 'order' | 'chips' | 'topic' | 'question' | 'reveal' | 'ten' | 'over';

// What can be waited for, in the order of the show. The steps without a wait of their own are here too, so that every part of
// the show can go to them.
export type Step =
  | 'openShow' | 'turnGreen' | 'settleOpening' | 'beginTurns'
  | 'endChips' | 'openTopics' | 'drawTopic' | 'askQuestion' | 'showNextClue' | 'revealQuestion' | 'nextRound'
  | 'turnRunsOut' | 'nextTurn' | 'endTable';

// The contest for the first turn
export interface Opening {
  kind: OpeningKind;
  balls: number | null;
  // When the light turned green (only in the buzzer contest)
  greenAt: number | null;
  answers: Map<number, GivenAnswer>;
  // The result, the starter first
  order: Placed[] | null;
}

// rules = the pots, before the first chip; secret = the secret chips, when they can be hidden for the first time
export type Explanation = 'rules' | 'secret' | null;

// The break before a topic is chosen
export interface ChipBreak {
  // What the host tells about in this break, in the first game of a room
  explain: Explanation;
  // The earned chips that have not been dropped yet
  earned: EarnedChip[];
  // May secret chips be hidden, who has done it, and who has said that they are ready
  secret: boolean;
  hid: Set<number>;
  done: Set<number>;
  timeMs: number;
}

// The topics that rose from the bowl with their pots, and who chooses
export interface Offer {
  topics: Topic[];
  pots: Pots;
  chooserId: number;
  picked: Topic | null;
}

// One question of a game: the options in the order of this game, and the results after the reveal
export interface Round {
  question: TriviaQuestion;
  // The first question of its kind in this game, so the host tells what to do
  first: boolean;
  options: string[] | null;
  timeMs: number;
  // How many clues have appeared (only in a question with clues)
  cluesShown: number;
  answers: Map<number, GivenAnswer>;
  results: Map<number, Result>;
  // The pot of the topic, who plays for it, and who got it
  pot: number;
  chooserId: number | null;
  potResult: PotResult | null;
}

export interface Room extends RoomWithClock<Step> {
  code: string;
  hostId: number;
  solo: boolean;
  settings: TriviaSettings;
  phase: Phase;
  players: Map<number, Player>;
  // How many games have been started in this room
  games: number;
  // The planned kind of every question of the game
  plan: QuestionKind[];
  index: number;
  opening: Opening | null;
  openingsLeft: OpeningKind[];
  // Who plays this game, the starter first, and the turns to choose that are left
  order: number[];
  turns: number[];
  offer: Offer | null;
  // The pots of the next choice, the secret chips in them, and the chips that the last question gave
  pots: Pots;
  hidden: SecretChip[];
  earned: EarnedChip[];
  chips: ChipBreak | null;
  // The question that has been drawn for the chosen topic
  next: TriviaQuestion | null;
  rounds: Round[];
  // Ten Bowls: the tables of the game, the number of the present turn and its length, what happens at the end of a table,
  // and whether the host has told the rules in this room
  tables: Table[];
  turnCount: number;
  turnMs: number;
  tableEnd: { alone: boolean; last: boolean; explainMs: number; nextInMs: number } | null;
  tenTold: boolean;
  // When the present step started
  startedAt: number;
  // Questions asked in this room, also in the earlier games, and how familiar the questions are to the players
  used: Set<string>;
  seen: Map<string, Seen>;
  // The earlier games of the players, from the newest to the oldest, and the stories that the host has told of them
  past: PastGame[];
  told: Set<string>;
  chat: ChatMessage[];
  lastReveal: object | null;
  lastOver: object | null;
  emptySince: number | null;
  // Who the game was started with, for the anonymous usage totals (usage/counters.ts)
  playKind?: TriviaPlayKind;
}

const EMPTY_ROOM_TTL_MS = 2 * 60 * 1000;

export const rooms = new Map<string, Room>();
let ns: Namespace | null = null;

export function setNamespace(namespace: Namespace) {
  ns = namespace;
}

// Every message tells when it was sent. A device that gets it late can catch up with the others.
export function roomEmit(room: Room, event: string, data?: object | null) {
  ns?.to(room.code).emit(event, { ...data, at: Date.now() });
}

// Only to one player, on all of their devices
export function playerEmit(player: Player, event: string, data: unknown) {
  if (player.sockets.size > 0) ns?.to([...player.sockets]).emit(event, data);
}

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.emptySince && now - room.emptySince > EMPTY_ROOM_TTL_MS) destroyRoom(room);
  }
}, 60 * 1000).unref();

export function destroyRoom(room: Room) {
  clearTimeout(room.timer);
  rooms.delete(room.code);
}

// Only values from the allowed list are accepted; anything else is ignored
export function sanitizeSettings(input: Partial<TriviaSettings>, current: TriviaSettings): TriviaSettings {
  const game = input.game ?? current.game;
  const counts = countsOf(game);
  const count = [input.count, current.count].find(c => counts.includes(c as number)) ?? counts[0]!;
  return { game, count, explain: input.explain ?? current.explain };
}

export const presentIds = (room: Room): ReadonlySet<number> => new Set(connectedPlayers(room).map(p => p.userId));

export const currentRound = (room: Room): Round | undefined => room.rounds[room.index];

export function roomInfo(room: Room) {
  return {
    roomCode: room.code,
    hostId: room.hostId,
    solo: room.solo,
    phase: room.phase,
    settings: room.settings,
    players: [...room.players.values()].map(p => ({
      userId: p.userId,
      username: p.username,
      avatarEmoji: p.avatarEmoji,
      avatarColor: p.avatarColor,
      avatarImage: p.avatarImage,
      puppet: p.puppet,
      connected: p.sockets.size > 0,
      score: p.score,
      streak: p.streak,
      boost: p.boost,
      // Everyone sees how many secret chips the others have left
      secrets: p.secrets.length,
      answered: room.phase === 'question' && !!currentRound(room)?.answers.has(p.userId),
    })),
    paused: clock.pauseInfo(room),
  };
}

export function broadcastRoom(room: Room) {
  roomEmit(room, 'tv:room', roomInfo(room));
}

// A step may start in the future, when the host talks first: then the time that is left is longer than the time of the step
const remaining = (room: Room, timeMs: number) => Math.max(0, timeMs - (Date.now() - room.startedAt));

// How many questions the game has. The turns of a player who has left are not counted.
const totalRounds = (room: Room) => room.index + 1 + turnsToCome(room.turns, presentIds(room));

// The contest as the players see it. The number of balls has to be sent already at the start, because the browser draws
// them. The first turn is the only thing that could be won by looking it up from the messages.
export function publicOpening(room: Room) {
  if (!room.opening) return null;
  const { kind, balls, greenAt, answers, order } = room.opening;
  const timeMs = kind === 'guess' ? TIMING.look + TIMING.guess : null;
  return {
    kind, balls, green: greenAt !== null, answered: [...answers.keys()], order,
    introMs: Math.max(0, room.startedAt - Date.now()),
    lookMs: kind === 'guess' ? TIMING.look : null,
    timeMs,
    remainingMs: timeMs && remaining(room, timeMs),
  };
}

export function publicChips(room: Room) {
  if (!room.chips) return null;
  const { explain, earned, secret, hid, done, timeMs } = room.chips;
  // The turn of this round has not been taken yet, so it is still among the turns to come
  return { index: room.index, total: totalRounds(room) - 1, topics: TOPICS, pots: room.pots, explain, earned, secret, hid: [...hid], done: [...done], timeMs, remainingMs: remaining(room, timeMs) };
}

// The secret chips of one player: what is left, and where the others are hidden. Sent only to the player.
export function handOf(room: Room, player: Player) {
  return {
    secrets: player.secrets,
    hidden: room.hidden.filter(c => c.userId === player.userId).map(({ topic, value }) => ({ topic, value })),
  };
}

export function publicOffer(room: Room) {
  if (!room.offer) return null;
  return { index: room.index, total: totalRounds(room), ...room.offer, timeMs: TIMING.topic, remainingMs: remaining(room, TIMING.topic) };
}

// The question as the players see it while answering: nothing here tells the answer
export function publicQuestion(room: Room) {
  const round = currentRound(room);
  if (!round) return null;
  const { question: q, first, options, timeMs, cluesShown, pot, chooserId } = round;
  return {
    index: room.index,
    total: totalRounds(room),
    topic: q.topic,
    kind: q.kind,
    first,
    text: q.text,
    options,
    stick: q.kind === 'number' ? q.stick : null,
    ends: q.kind === 'order' ? q.ends : null,
    clues: q.kind === 'clues' ? q.clues.slice(0, cluesShown) : null,
    pot,
    chooserId,
    timeMs,
    remainingMs: remaining(room, timeMs),
  };
}

// Over a restart of the server
keepRooms('trivia', {
  version: 3,
  freeze: () => {
    const frozen = [...rooms.values()].filter(room => connectedPlayers(room).length > 0).map(room => ({ code: room.code, state: clock.freeze(room) }));
    rooms.clear();
    return frozen;
  },
  revive: (room: Room) => {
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

export function createRoom(hostId: number, solo: boolean): Room {
  let code = generateRoomCode();
  while (rooms.has(code)) code = generateRoomCode();
  const room: Room = {
    code, hostId, solo, settings: { game: 'pots', count: TRIVIA_COUNTS[0]!, explain: true }, phase: 'lobby', players: new Map(), games: 0, plan: [], index: -1,
    opening: null, openingsLeft: [], order: [], turns: [], offer: null, pots: emptyPots(), hidden: [], earned: [], chips: null, next: null, rounds: [], tables: [], turnCount: 0, turnMs: 0, tableEnd: null, tenTold: false, startedAt: 0, used: new Set(), seen: new Map(), past: [], told: new Set(), chat: [], lastReveal: null, lastOver: null,
    emptySince: Date.now(), scheduled: null, paused: null,
  };
  rooms.set(code, room);
  return room;
}
