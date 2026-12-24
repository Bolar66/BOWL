import type { ReportReason } from '../../../shared/trivia';
import { request } from './request';

export type FeedbackCategory = 'bug' | 'idea' | 'other';

export async function sendFeedback(token: string, category: FeedbackCategory, message: string): Promise<void> {
  await request('/feedback', { method: 'POST', token, body: { category, message, page: window.location.pathname }, failed: 'Sending the feedback failed' });
}

// Something is wrong with a question of the trivia show
export async function reportQuestion(token: string, question: string, reason: ReportReason | null): Promise<void> {
  await request('/feedback/question', { method: 'POST', token, body: { question, reason }, failed: 'Sending the feedback failed' });
}
