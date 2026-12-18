import type { Socket } from 'socket.io';
import { CHAT_HISTORY, EMOTES, cleanChatText, nextChatId, type ChatMessage } from '../utils/chat';
import { TokenBucket } from './tokenBucket';

// Pelihuoneiden yhteinen chat (kivi-paperi-sakset ja lippuvisa): viestin siivous, emotet,
// historia ja oma tiukempi tahti tulvituksen estoon (5 viestin kertymä, uusi 1,5 s välein).
export function createChatComposer(socket: Socket) {
  const bucket = new TokenBucket(5, 1000 / 1500);

  // Palauttaa huoneeseen lähetettävän viestin (ja lisää sen historiaan) tai null, jos viesti hylätään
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
