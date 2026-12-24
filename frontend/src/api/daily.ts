import type { Daily, DailyAnswer } from '../../../shared/daily';
import type { AnswerValue } from '../../../shared/trivia';
import { apiAsset } from '../config';
import { record } from '../xray/log';
import { request } from './request';

export async function getDaily(token: string): Promise<Daily> {
  const daily = await request<Daily>('/daily', { token });
  record('/daily', false, 'GET /daily', daily);
  return { ...daily, tasks: daily.tasks.map(t => ({ ...t, image: t.image && apiAsset(t.image) })) };
}

// The first answer counts: the server gives the same reply again if it is sent twice
export async function answerDaily(token: string, day: string, task: number, value: AnswerValue): Promise<DailyAnswer> {
  record('/daily', true, 'POST /daily/answer', { day, task, value });
  const answer = await request<DailyAnswer>('/daily/answer', { token, method: 'POST', body: { day, task, value } });
  record('/daily', false, 'POST /daily/answer', answer);
  return answer;
}
