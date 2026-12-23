import { request } from './request';

export type FeedbackCategory = 'bug' | 'idea' | 'other';

export async function sendFeedback(token: string, category: FeedbackCategory, message: string): Promise<void> {
  await request('/feedback', { method: 'POST', token, body: { category, message, page: window.location.pathname }, failed: 'Sending the feedback failed' });
}
