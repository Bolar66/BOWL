import { request } from './request';

export interface Game {
  id: number;
  room_code: string;
  mode: string;
  wins_required: number;
  status: string;
}

export async function createGame(token: string, mode: string, winsRequired: number): Promise<Game> {
  const data = await request<{ game: Game }>('/games', { method: 'POST', token, body: { mode, winsRequired }, failed: 'Creating the room failed' });
  return data.game;
}

export function joinGame(token: string, roomCode: string) {
  return request<{ gameId: number; roomCode: string }>(`/games/${roomCode}/join`, { method: 'POST', token, failed: 'Joining the room failed' });
}
