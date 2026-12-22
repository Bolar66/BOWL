import { CHAT_HISTORY, EMOTES, cleanChatText, nextChatId, type ChatMessage } from '../utils/chat';
import type { AuthedSocket } from './socketAuth';
import { TokenBucket } from './tokenBucket';

// The limit belongs to the player and not to the connection, so opening more connections does not help
const buckets = new Map<number, TokenBucket>();
function bucketOf(userId: number): TokenBucket {
  let bucket = buckets.get(userId);
  if (!bucket) {
    if (buckets.size > 10_000) for (const [id, b] of buckets) if (b.isFull()) buckets.delete(id);
    bucket = new TokenBucket(5, 1000 / 1500);
    buckets.set(userId, bucket);
  }
  return bucket;
}

// The chat shared by the rooms of all games: cleaning up messages, emotes, history and a stricter limit of its own against
// flooding (5 messages saved up, a new one every 1.5 s).
export function createChatComposer(socket: AuthedSocket) {
  const bucket = bucketOf(socket.userId!);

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
