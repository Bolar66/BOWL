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
  // The code may also be the code of a knockout cup, which has a page of its own
  return request<{ roomCode: string; knockout?: boolean }>(`/games/${roomCode}/join`, { method: 'POST', token, failed: 'Joining the room failed' });
}
