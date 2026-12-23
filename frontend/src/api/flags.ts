import type { AvatarData } from '../components/Avatar';
import type { QuizLevel } from '../constants/flags';
import { request } from './request';

// A row of the records of a quiz game: the best solo result of the player or a friend
export interface SoloRecord extends AvatarData {
  best: number;
  isMe: boolean;
}

// The best solo results of one level and length
export async function getFlagRecords(token: string, level: QuizLevel, count: number): Promise<SoloRecord[]> {
  const data = await request<{ records: SoloRecord[] }>(`/flags/records?level=${level}&count=${count}`, { token });
  return data.records;
}
