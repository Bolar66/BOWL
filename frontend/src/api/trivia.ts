import { io, type Socket } from 'socket.io-client';
import type { TriviaClientEvents, RoomCreated, UntypedEvents } from '../../../shared/socketEvents';
import { API_URL, SERVER_URL } from '../config';
import { AuthError } from './games';
import type { AvatarData } from '../components/Avatar';

export interface TriviaRecord extends AvatarData {
  best: number;
  isMe: boolean;
}

// The best solo results of one game length
export async function getTriviaRecords(token: string, count: number): Promise<TriviaRecord[]> {
  const res = await fetch(`${API_URL}/trivia/records?count=${count}`, { headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) throw new AuthError('Your login has expired. Please log in again.');
  if (!res.ok) throw new Error(data.error || 'The records could not be loaded');
  return data.records;
}

// Creates a trivia room on the server and returns its code
export function createTriviaRoom(token: string, solo: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket: Socket<UntypedEvents, TriviaClientEvents> = io(`${SERVER_URL}/trivia`, { auth: { token } });
    const fail = (err: Error) => { socket.disconnect(); reject(err); };
    socket.on('connect_error', fail);
    socket.on('connect', () => {
      socket.timeout(8000).emit('tv:create', { solo }, (err: Error | null, res?: RoomCreated) => {
        socket.disconnect();
        if (!err && res && 'roomCode' in res) resolve(res.roomCode);
        else reject(new Error(res && 'error' in res ? res.error : 'Creating the room failed'));
      });
    });
  });
}
