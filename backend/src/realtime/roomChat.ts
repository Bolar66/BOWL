import type { Socket } from 'socket.io';
import { CHAT_HISTORY, EMOTES, cleanChatText, nextChatId, type ChatMessage } from '../utils/chat';
import { TokenBucket } from './tokenBucket';

// The chat shared by the game rooms (rock-paper-scissors and the flag quiz): cleaning up messages, emotes,
// history and a stricter limit of its own against flooding (5 messages saved up, a new one every 1.5 s).
export function createChatComposer(socket: Socket) {
  const bucket = new TokenBucket(5, 1000 / 1500);

  // Returns the message to send to the room (and adds it to the history), or null if the message is dropped
  return (sender: { userId: number; username: string }, data: { text?: unknown; emote?: unknown }, history: ChatMessage[]) => {
    if (!bucket.hasToken()) {
      socket.emit('chat:slowdown');
      return null;
    }
    const isEmote = typeof data.emote === 'string' && EMOTES.has(data.emote);
    const content = isEmote ? data.emote as string : cleanChatText(data.text);
    if (!content) return null;
    bucket.consume();

    const message: ChatMessage = {
      id: nextChatId(), userId: sender.userId, username: sender.username, text: content, emote: isEmote, at: Date.now(),
    };
    history.push(message);
    if (history.length > CHAT_HISTORY) history.splice(0, history.length - CHAT_HISTORY);
    return message;
  };
}
