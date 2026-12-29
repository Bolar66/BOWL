import { io } from 'socket.io-client';
import type { FiftyTwoClientPayloads, FlagClientPayloads, HoldemClientPayloads, LastCardClientPayloads, RoomCreated, ShuffleboardClientPayloads, TriviaClientPayloads } from '../../../shared/socketEvents';
import { SERVER_URL } from '../config';
import { LIVE_OPTIONS } from '../hooks/liveConnection';
import { AuthError, NO_ANSWER, NO_CONNECTION } from './request';

// These games make their rooms over the socket connection
const EVENTS = { flags: 'fq:create', trivia: 'tv:create', shuffleboard: 'sb:create', knockout: 'ko:create', 'last-card': 'lc:create', 'fifty-two': 'ft:create', holdem: 'he:create' } as const;
interface Options {
  flags: FlagClientPayloads['fq:create'];
  trivia: TriviaClientPayloads['tv:create'];
  shuffleboard: ShuffleboardClientPayloads['sb:create'];
  knockout: Record<string, never>;
  'last-card': LastCardClientPayloads['lc:create'];
  'fifty-two': FiftyTwoClientPayloads['ft:create'];
  holdem: HoldemClientPayloads['he:create'];
}
export type LiveGame = keyof Options;
// The games that have a front page of their own
export type MenuGame = Exclude<LiveGame, 'knockout'>;
const PATIENCE_MS = 8_000;

// Creates a room on the server and returns its code
export function createLiveRoom<Game extends LiveGame>(game: Game, token: string, options: Options[Game]): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = io(`${SERVER_URL}/${game}`, { ...LIVE_OPTIONS, auth: { token } });
    const end = (finish: () => void) => { clearTimeout(timer); socket.disconnect(); finish(); };
    const fail = (err: Error) => end(() => reject(err));
    // A connection that has died without the browser noticing gives no error
    const timer = setTimeout(() => fail(new Error(NO_CONNECTION)), PATIENCE_MS);
    socket.on('connect_error', err => {
      // active = the connection itself failed. Otherwise the server answered and refused.
      if (socket.active) fail(new Error(NO_CONNECTION));
      else fail(err.message === 'Invalid token' ? new AuthError('Your login has expired. Please log in again.') : err);
    });
    socket.on('connect', () => {
      clearTimeout(timer);
      socket.timeout(PATIENCE_MS).emit(EVENTS[game], options, (err: Error | null, res?: RoomCreated) => {
        if (err || !res) fail(new Error(NO_ANSWER));
        else if ('error' in res) fail(new Error(res.error));
        else end(() => resolve(res.roomCode));
      });
    });
    socket.connect();
  });
}
