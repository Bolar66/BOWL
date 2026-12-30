import type { LobbySettings, Mode } from './kpsl';
import type { QuizLevel, QuizSettings } from './flags';
import type { KnockoutSettings, Side } from './knockout';
import type { FiftyTwoSettings } from './fiftyTwo';
import type { HoldemSettings } from './holdem';
import type { Colour, LastCardSettings } from './lastCard';
import type { Shot, ShuffleboardSettings } from './shuffleboard';
import type { AnswerValue, Throwable, Topic, TriviaSettings } from './trivia';

// The socket messages that the browser sends to the server, and their content. The frontend sends messages
// with these types (the compiler checks the name and the fields), and the server checks every incoming
// message with a zod schema tied to the same types (backend/src/realtime/schemas.ts). The server still trusts
// nothing: limits and permissions are always checked in the handler of the message.

export interface ChatInput { text?: string; emote?: string }

// Rock-paper-scissors (the default namespace). Every message has a room code.
export interface KpslClientPayloads {
  'room:join': { roomCode: string };
  'room:leave': { roomCode: string };
  'room:addBot': { roomCode: string };
  'room:removeBot': { roomCode: string; userId: number };
  'settings:update': { roomCode: string; settings: Partial<LobbySettings> };
  'game:start': { roomCode: string } & Partial<LobbySettings>;
  'ready:submit': { roomCode: string };
  'ready:cancel': { roomCode: string };
  // Go on without the players who are not ready (possible after a while)
  'ready:goOn': { roomCode: string };
  'game:replay': { roomCode: string; autoStart?: boolean; mode?: Mode; winsRequired?: number };
  'pick:submit': { roomCode: string; symbol: string };
  'chat:send': { roomCode: string } & ChatInput;
  'easter:light': { roomCode: string };
  'game:pauseToggle': { roomCode: string };
}

// Flag quiz (the /flags namespace). A connection belongs to one room, so the code is needed only when
// joining.
export interface FlagClientPayloads {
  'fq:create': { solo?: boolean; level?: QuizLevel; practice?: string[] };
  'fq:join': { roomCode: string };
  'fq:leave': undefined;
  'fq:settings': { settings: Partial<QuizSettings> };
  'fq:start': { settings?: Partial<QuizSettings> };
  'fq:pause': undefined;
  'fq:ready': { ready: boolean };
  'fq:goOn': undefined;
  'fq:toLobby': undefined;
  'fq:answer': { index: number; value: string | number | boolean };
  'fq:hint': { index: number; type: 'letters' | 'fifty' };
  'chat:send': ChatInput;
}

// Trivia quiz (the /trivia namespace). A connection belongs to one room, as in the flag quiz.
export interface TriviaClientPayloads {
  'tv:create': { solo?: boolean };
  'tv:join': { roomCode: string };
  'tv:leave': undefined;
  'tv:settings': { settings: Partial<TriviaSettings> };
  'tv:start': { settings?: Partial<TriviaSettings> };
  // The opening contest: the guessed number of balls, or the milliseconds from green to the press (-1 = too early)
  'tv:openingAnswer': { value: number };
  'tv:chip': { topic: Topic; value: number; secret: boolean };
  'tv:chipsDone': undefined;
  'tv:pickTopic': { topic: Topic; boost?: boolean };
  'tv:answer': { index: number; value: AnswerValue };
  // Ten Bowls: opening a bowl or stopping. The number of the turn tells which turn the player saw.
  'tv:open': { turn: number; option: number };
  'tv:stop': { turn: number };
  // At another player, or at the host (0)
  'tv:throw': { to: number; what: Throwable };
  'tv:pause': undefined;
  'tv:ready': { ready: boolean };
  'tv:goOn': undefined;
  'tv:toLobby': undefined;
  'chat:send': ChatInput;
}

// Shuffleboard (the /shuffleboard namespace). A connection belongs to one room, as in the quizzes.
export interface ShuffleboardClientPayloads {
  'sb:create': { solo?: boolean };
  'sb:join': { roomCode: string };
  'sb:leave': undefined;
  'sb:settings': { settings: Partial<ShuffleboardSettings> };
  'sb:start': { settings?: Partial<ShuffleboardSettings> };
  // The number of the throw, and the throw itself
  'sb:throw': { index: number; shot: Shot };
  // Where the hand holds the weight before the throw, in thousandths
  'sb:aim': { x: number; y: number };
  // The device has shown everything before the throw with this number
  'sb:shown': { index: number };
  'sb:pause': undefined;
  'sb:ready': { ready: boolean };
  'sb:goOn': undefined;
  'sb:toLobby': undefined;
  'chat:send': ChatInput;
}

// A knockout cup of rock-paper-scissors (the /knockout namespace). A connection belongs to one room, as in the quizzes.
export interface KnockoutClientPayloads {
  'ko:create': undefined;
  'ko:join': { roomCode: string };
  'ko:leave': undefined;
  'ko:settings': { settings: Partial<KnockoutSettings> };
  'ko:start': { settings?: Partial<KnockoutSettings> };
  // Who goes through. The number of the match tells which one the player saw.
  'ko:guess': { match: number; side: Side };
  'ko:pick': { match: number; round: number; symbol: string };
  'ko:addBot': undefined;
  'ko:removeBot': { userId: number };
  'ko:pause': undefined;
  'ko:ready': { ready: boolean };
  'ko:goOn': undefined;
  'ko:toLobby': undefined;
  'chat:send': ChatInput;
}

// Last Card (the /last-card namespace). A connection belongs to one room, as in the quizzes.
export interface LastCardClientPayloads {
  // A solo game is played against bots, and nobody else can join it
  'lc:create': { solo?: boolean };
  'lc:join': { roomCode: string };
  'lc:leave': undefined;
  'lc:settings': { settings: Partial<LastCardSettings> };
  'lc:start': { settings?: Partial<LastCardSettings> };
  // The number of the card, and the colour to follow when it is a wild one. more = the cards that are thrown on it at the same
  // time, if the room has that rule. The last one is on top.
  'lc:throw': { card: number; colour?: Colour; more?: number[] };
  'lc:draw': undefined;
  // The drawn card is not thrown
  'lc:keep': undefined;
  // The +4 was a bluff
  'lc:doubt': undefined;
  // "Last card!"
  'lc:say': undefined;
  // Somebody else forgot to say it
  'lc:catch': undefined;
  // The player is here after all, and plays the own cards again
  'lc:back': undefined;
  'lc:addBot': undefined;
  'lc:removeBot': { userId: number };
  'lc:pause': undefined;
  'lc:ready': { ready: boolean };
  'lc:goOn': undefined;
  'lc:toLobby': undefined;
  'chat:send': ChatInput;
}

// 52 (the /fifty-two namespace). A connection belongs to one room, as in the quizzes.
export interface FiftyTwoClientPayloads {
  // A solo game is played against bots, and nobody else can join it
  'ft:create': { solo?: boolean };
  'ft:join': { roomCode: string };
  'ft:leave': undefined;
  'ft:settings': { settings: Partial<FiftyTwoSettings> };
  'ft:start': { settings?: Partial<FiftyTwoSettings> };
  // The cards to change. None of them: the player keeps the hand.
  'ft:swap': { cards: string[] };
  // What the player has picked so far. These are changed if the time runs out before the decision.
  'ft:pick': { cards: string[] };
  // Tells the hand to the others, or keeps quiet about it
  'ft:tell': { aloud: boolean };
  'ft:play': { card: string };
  // The player is here after all, and plays the own cards again
  'ft:back': undefined;
  'ft:addBot': undefined;
  'ft:removeBot': { userId: number };
  'ft:pause': undefined;
  'ft:ready': { ready: boolean };
  'ft:goOn': undefined;
  'ft:toLobby': undefined;
  'chat:send': ChatInput;
}

// Texas hold'em (the /holdem namespace). A connection belongs to one room, as in the quizzes.
export interface HoldemClientPayloads {
  // A solo game is played against bots, and nobody else can join it
  'he:create': { solo?: boolean };
  'he:join': { roomCode: string };
  'he:leave': undefined;
  'he:settings': { settings: Partial<HoldemSettings> };
  'he:start': { settings?: Partial<HoldemSettings> };
  'he:fold': undefined;
  // Pays what it costs to stay in. If it costs nothing, this is a check.
  'he:call': undefined;
  // A bet or a raise: the whole amount in front of the player after it
  'he:raise': { to: number };
  // The player is here after all, and decides again
  'he:back': undefined;
  'he:addBot': undefined;
  'he:removeBot': { userId: number };
  'he:pause': undefined;
  'he:ready': { ready: boolean };
  'he:goOn': undefined;
  'he:toLobby': undefined;
  'chat:send': ChatInput;
}

// Socket.IO event maps (socket.emit checks the name and content of a message against these)
type EventsOf<P> = { [E in keyof P]: P[E] extends undefined ? () => void : (payload: P[E]) => void };

// The time on the clock of the server, asked for during a game
type AskTime = (ack: (now: number) => void) => void;

export type KpslClientEvents = EventsOf<KpslClientPayloads> & { 'room:time': AskTime };
// The answer to making a room: its code, or why it was not made
export type RoomCreated = { roomCode: string } | { error: string };
export type FlagClientEvents = Omit<EventsOf<FlagClientPayloads>, 'fq:create'> & {
  'fq:create': (payload: FlagClientPayloads['fq:create'], ack: (res: RoomCreated) => void) => void;
  'fq:time': AskTime;
};
export type TriviaClientEvents = Omit<EventsOf<TriviaClientPayloads>, 'tv:create'> & {
  'tv:create': (payload: TriviaClientPayloads['tv:create'], ack: (res: RoomCreated) => void) => void;
  'tv:time': AskTime;
};
export type ShuffleboardClientEvents = Omit<EventsOf<ShuffleboardClientPayloads>, 'sb:create'> & {
  'sb:create': (payload: ShuffleboardClientPayloads['sb:create'], ack: (res: RoomCreated) => void) => void;
  'sb:time': AskTime;
};

export type KnockoutClientEvents = Omit<EventsOf<KnockoutClientPayloads>, 'ko:create'> & {
  'ko:create': (payload: object, ack: (res: RoomCreated) => void) => void;
  'ko:time': AskTime;
};

export type LastCardClientEvents = Omit<EventsOf<LastCardClientPayloads>, 'lc:create'> & {
  'lc:create': (payload: LastCardClientPayloads['lc:create'], ack: (res: RoomCreated) => void) => void;
  'lc:time': AskTime;
};

export type FiftyTwoClientEvents = Omit<EventsOf<FiftyTwoClientPayloads>, 'ft:create'> & {
  'ft:create': (payload: FiftyTwoClientPayloads['ft:create'], ack: (res: RoomCreated) => void) => void;
  'ft:time': AskTime;
};

export type HoldemClientEvents = Omit<EventsOf<HoldemClientPayloads>, 'he:create'> & {
  'he:create': (payload: HoldemClientPayloads['he:create'], ack: (res: RoomCreated) => void) => void;
  'he:time': AskTime;
};

// Messages from the server are not typed here (only outgoing ones); this is the same as the Socket.IO default
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type UntypedEvents = { [event: string]: (...args: any[]) => void };
