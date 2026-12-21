import type { LobbySettings, Mode } from './kpsl';
import type { QuizLevel, QuizSettings } from './flags';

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
  'fq:toLobby': undefined;
  'fq:answer': { index: number; value: string | number | boolean };
  'fq:hint': { index: number; type: 'letters' | 'fifty' };
  'chat:send': ChatInput;
}

// Socket.IO event maps (socket.emit checks the name and content of a message against these)
type EventsOf<P> = { [E in keyof P]: P[E] extends undefined ? () => void : (payload: P[E]) => void };

export type KpslClientEvents = EventsOf<KpslClientPayloads>;
export type FlagClientEvents = Omit<EventsOf<FlagClientPayloads>, 'fq:create'> & {
  'fq:create': (payload: FlagClientPayloads['fq:create'], ack: (res: { roomCode: string }) => void) => void;
};

// Messages from the server are not typed here (only outgoing ones); this is the same as the Socket.IO default
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type UntypedEvents = { [event: string]: (...args: any[]) => void };
