import { io, type Socket } from 'socket.io-client';
import type { FlagClientEvents, UntypedEvents } from '../../../shared/socketEvents';
import { API_URL, SERVER_URL } from '../config';
import { AuthError } from './games';
import type { QuizLevel } from '../constants/flags';

export interface FlagRecord {
  userId: number;
  username: string;
  avatarEmoji: string | null;
  avatarColor: string | null;
  avatarImage: string | null;
  best: number;
  isMe: boolean;
}

export async function getFlagRecords(token: string, level: QuizLevel, count: number): Promise<FlagRecord[]> {
  const res = await fetch(`${API_URL}/flags/records?level=${level}&count=${count}`, { headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) throw new AuthError('Your login has expired. Please log in again.');
  if (!res.ok) throw new Error(data.error || 'The records could not be loaded');
  return data.records;
}

// Creates a flag quiz room on the server and returns its code. practice = practice on the given flags.
export function createFlagRoom(token: string, options: { solo: boolean; practice?: string[] }): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket: Socket<UntypedEvents, FlagClientEvents> = io(`${SERVER_URL}/flags`, { auth: { token } });
    const fail = (err: Error) => { socket.disconnect(); reject(err); };
    socket.on('connect_error', fail);
    socket.on('connect', () => {
      socket.timeout(8000).emit('fq:create', options, (err: Error | null, res: { roomCode: string }) => {
        socket.disconnect();
        if (err || !res?.roomCode) reject(new Error('Creating the room failed'));
        else resolve(res.roomCode);
      });
    });
  });
}
