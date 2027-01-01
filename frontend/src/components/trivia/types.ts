import type { AvatarData } from '../Avatar';
import type { ChatMessage } from '../../constants/chat';
import type { OpenedBowl, Seat, TableMove } from '../../../../shared/ten';
import type { AnswerValue, ChipReason, NumberFormat, OpeningKind, PotOutcome, QuestionKind, RivalStory, Stick, Story, Throwable, Topic, TriviaGame, TriviaSettings } from '../../../../shared/trivia';

// What the server sends in the trivia quiz (backend/src/games/trivia/rooms.ts and game.ts)

export type TriviaPhase = 'lobby' | 'starting' | 'opening' | 'order' | 'chips' | 'topic' | 'question' | 'reveal' | 'ten' | 'over';
export type Pots = Record<Topic, number>;

export interface TriviaPlayer extends AvatarData {
  connected: boolean;
  score: number;
  streak: number;
  boost: number;
  // How many secret chips are left
  secrets: number;
  answered: boolean;
}

export interface TriviaRoomInfo {
  roomCode: string;
  hostId: number;
  solo: boolean;
  phase: TriviaPhase;
  settings: TriviaSettings;
  players: TriviaPlayer[];
  paused: { byName: string; byRestart?: boolean; ready: number[]; total: number; goOnInMs: number | null } | null;
}

export interface Timed { timeMs: number; remainingMs: number }

export interface TriviaOpening {
  kind: OpeningKind;
  balls: number | null;
  green: boolean;
  answered: number[];
  // The starter first
  order: { userId: number; value: number | null }[] | null;
  introMs: number;
  lookMs: number | null;
  timeMs: number | null;
  remainingMs: number | null;
}

export interface TriviaChips extends Timed {
  index: number;
  total: number;
  topics: Topic[];
  pots: Pots;
  explain: 'rules' | 'secret' | null;
  earned: { userId: number; value: number; reason: ChipReason }[];
  secret: boolean;
  hid: number[];
  done: number[];
}

export interface TriviaOffer extends Timed {
  index: number;
  total: number;
  topics: Topic[];
  pots: Pots;
  chooserId: number;
  picked: Topic | null;
}

export interface TriviaQuestion extends Timed {
  index: number;
  total: number;
  topic: Topic;
  kind: QuestionKind;
  // The first question of its kind in this game: the host tells what to do
  first: boolean;
  text: string;
  options: string[] | null;
  stick: Stick | null;
  ends: [string, string] | null;
  clues: string[] | null;
  pot: number;
  chooserId: number | null;
}

export interface TriviaResult {
  userId: number;
  value: AnswerValue | null;
  points: number;
  bonus: number;
  correct: boolean;
  closest: boolean;
  // The share of the pot
  pot: number;
}

export interface AnsweredQuestion {
  index: number;
  // The number of the question in the question bank. An older server does not tell it.
  id?: string;
  topic: Topic;
  // ten = a table of Ten Bowls
  kind: QuestionKind | 'ten';
  text: string;
  options: string[] | null;
  stick: Stick | null;
  ends: [string, string] | null;
  clues: string[] | null;
  solution: AnswerValue;
  values: { numbers: number[]; format: NumberFormat } | null;
  fact: string | null;
  sources: string[];
  pot: { size: number; chooserId: number | null; outcome: PotOutcome; secrets: { userId: number; value: number }[] };
  results: TriviaResult[];
}

export interface TriviaReveal extends AnsweredQuestion {
  kind: QuestionKind;
  boosts: { userId: number; value: number }[];
  alone: boolean;
  last: boolean;
  // How long the host reads the explanation aloud, or 0
  explainMs: number;
  nextInMs: number;
  // How long ago the reveal began
  elapsedMs: number;
}

// A table of Ten Bowls
export interface TriviaTable extends Timed {
  index: number;
  total: number;
  topic: Topic;
  text: string;
  options: string[];
  // In the order of the turns
  seats: Seat[];
  opened: OpenedBowl[];
  turnId: number | null;
  // The number of the turn
  turn: number;
  move: TableMove | null;
  // The host tells the rules first
  first: boolean;
  // How many of the ten are right, and what the next one is worth
  right: number;
  worth: number;
  // The end of the table: the answers that were not found, too
  over: {
    id: string; solution: number[]; fact: string; sources: string[];
    alone: boolean; last: boolean; explainMs: number; nextInMs: number; elapsedMs: number;
  } | null;
}

export interface TriviaStanding extends AvatarData {
  score: number;
  correct: number;
  closest: number;
  placement: number;
  bestTopic: Topic | null;
}

export interface TriviaOver {
  // An older server does not tell the game
  game?: TriviaGame;
  standings: TriviaStanding[];
  summary: AnsweredQuestion[];
  count: number;
  newRecord: boolean;
  previousBest: number | null;
  // What the win means after the earlier games
  story: RivalStory | null;
}

// The player's own secret chips: what is left, and where the others are hidden
export interface TriviaHand { secrets: number[]; hidden: { topic: Topic; value: number }[] }

export interface TriviaSnapshot extends TriviaRoomInfo {
  opening: TriviaOpening | null;
  chips: TriviaChips | null;
  offer: TriviaOffer | null;
  question: TriviaQuestion | null;
  reveal: TriviaReveal | null;
  table?: TriviaTable | null;
  over: TriviaOver | null;
  myAnswer: AnswerValue | null;
  hand: TriviaHand;
  chat: ChatMessage[];
}

// The time on the clock of the server when a message was sent

// ---------- The game as the page and the studio see it ----------
// When a step opens for answers and when it ends, on the clock of this device (performance.now)
export interface Clock { opensAt: number; endsAt: number; timeMs: number }

// The points that the top bar and the boards show. At a reveal they follow the show and not the message of the server.
export type Shown = Record<number, { score: number; streak: number; boost: number }>;

export interface TriviaView {
  room: TriviaRoomInfo;
  phase: TriviaPhase;
  // How long the opening of the show lasts, and whether it is the first game of the room
  starting: { inMs: number; first: boolean; story?: Story } | null;
  opening: (TriviaOpening & { clock: Clock }) | null;
  chips: (TriviaChips & { clock: Clock }) | null;
  offer: (TriviaOffer & { clock: Clock }) | null;
  question: (TriviaQuestion & { clock: Clock }) | null;
  // The reveal and when it came
  reveal: (TriviaReveal & { startedAt: number }) | null;
  // A table of Ten Bowls, and when its latest message came
  table: (TriviaTable & { clock: Clock; startedAt: number }) | null;
  over: TriviaOver | null;
  hand: TriviaHand;
  // The player's own answer, and who has answered the question or the contest
  myAnswer: AnswerValue | null;
  answered: number[];
  shown: Shown;
}

// What happened. The studio plays its show from these; "sync" means that the state came at once, after joining in the
// middle of a game, a lost connection or a pause.
export type ShowEvent =
  | { type: 'sync' | 'lobby' | 'people' | 'paused' | 'starting' | 'story' | 'opening' | 'green' | 'order' | 'chips' | 'topics' | 'question' | 'clue' | 'reveal' | 'over' }
  | { type: 'openingAnswered' | 'answered' | 'chipHidden' | 'chipsDone'; userId: number }
  // new = a new table, move = somebody opened a bowl or stopped, turn = the next player, over = the end of the table
  | { type: 'table'; what: 'new' | 'move' | 'turn' | 'over' }
  | { type: 'thrown'; from: number; to: number; what: Throwable }
  | { type: 'chipDropped'; userId: number; topic: Topic; value: number; pots: Pots }
  | { type: 'topicPicked'; topic: Topic; byUserId: number | null; boost: number; pot: number; voice?: string };

// late = how many milliseconds after the other devices this one shows the event
export type ShowListener = (event: ShowEvent, view: TriviaView, late: number) => void;
