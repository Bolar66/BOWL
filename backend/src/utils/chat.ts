import { hasVisibleText } from './validation';

// Chat in the game rooms: shared definitions and cleaning up messages (rock-paper-scissors and the flag quiz)
export interface ChatMessage {
  id: number;
  userId: number;
  username: string;
  text: string;
  emote: boolean;
  at: number;
}
export const CHAT_HISTORY = 30;
export const CHAT_MAX_LENGTH = 120;
// Allowed emotes (the quick bar); other emoji travel as normal messages
export const EMOTES = new Set(['😂', '🔥', '👏', '😎', '😤', '🤯', '💀', '🙏', '😭', '🫡', '👀', '🍿']);
let chatIdCounter = 1;
export function nextChatId() {
  return chatIdCounter++;
}

// Cleans up a message: removes control characters and invisible direction marks, collapses spaces. A message
// with nothing to see is dropped, because it would show as an empty bubble.
export function cleanChatText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value
    // Removes control characters, invisible spaces and direction marks (the joiner \u200d is kept for emoji)
    // eslint-disable-next-line no-control-regex -- removing control characters is the purpose of this expression
    .replace(/[\u0000-\u001f\u007f\u200b\u200c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Checked after cutting: the visible part may be beyond the maximum length
  const cut = Array.from(text).slice(0, CHAT_MAX_LENGTH).join('');
  return hasVisibleText(cut) ? cut : null;
}
