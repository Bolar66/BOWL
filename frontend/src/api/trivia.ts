import type { SoloRecord } from './flags';
import { request } from './request';

// The best solo results of one game length
export async function getTriviaRecords(token: string, count: number): Promise<SoloRecord[]> {
  const data = await request<{ records: SoloRecord[] }>(`/trivia/records?count=${count}`, { token });
  return data.records;
}
