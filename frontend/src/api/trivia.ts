import type { SoloRecord } from './flags';
import type { TriviaGame } from '../../../shared/trivia';
import { request } from './request';

// The best solo results of one game length
export async function getTriviaRecords(token: string, game: TriviaGame, count: number): Promise<SoloRecord[]> {
  const data = await request<{ records: SoloRecord[] }>(`/trivia/records?game=${game}&count=${count}`, { token });
  return data.records;
}
