import { useCallback, useEffect, useRef, useState } from 'react';
import type { BubbleData } from '../components/ChatBubble';
import { BUBBLE_MS, EMOTE_BUBBLE_MS, isBigEmoji, type ChatMessage } from '../constants/chat';
import { sfx } from '../constants/sound';

// Only listening to chat messages is needed from the socket, so the same hook works for the connections of
// both games
interface ChatSource {
  on(event: 'chat:message', listener: (message: ChatMessage) => void): unknown;
  off(event: 'chat:message', listener: (message: ChatMessage) => void): unknown;
}

const HISTORY_LENGTH = 30;

// The chat of a game room: message history, bubbles next to the profile pictures and unread messages
export function useRoomChat(socket: ChatSource | null, myUserId: number | undefined) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [bubbles, setBubbles] = useState<Record<number, BubbleData>>({});
  const [isOpen, setIsOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  // Read in a socket handler, so it is kept up to date in a ref
  const isOpenRef = useRef(false);
  useEffect(() => { isOpenRef.current = isOpen; }, [isOpen]);

  useEffect(() => {
    if (!socket) return;
    function onMessage(m: ChatMessage) {
      const big = isBigEmoji(m);
      setMessages(prev => [...prev.slice(-(HISTORY_LENGTH - 1)), m]);
      setBubbles(prev => ({ ...prev, [m.userId]: { id: m.id, text: m.text, emote: big } }));
      // The bubble disappears after a moment, unless the same player has sent a new message in the meantime
      setTimeout(() => setBubbles(prev => {
        if (prev[m.userId]?.id !== m.id) return prev;
        const next = { ...prev };
        delete next[m.userId];
        return next;
      }), big ? EMOTE_BUBBLE_MS : BUBBLE_MS);
      if (m.userId !== myUserId) {
        sfx.chat();
        if (!isOpenRef.current && !m.emote) setUnread(n => n + 1);
      }
    }
    socket.on('chat:message', onMessage);
    return () => { socket.off('chat:message', onMessage); };
  }, [socket, myUserId]);

  // Opening and closing mark the messages as read
  const open = useCallback(() => { setIsOpen(true); setUnread(0); }, []);
  const close = useCallback(() => { setIsOpen(false); setUnread(0); }, []);

  const last = messages[messages.length - 1];
  const lastMessage = last ? { name: last.userId === myUserId ? 'Sinä' : last.username, text: last.text } : null;

  // setHistory: the message history that comes with the state of the room (joining, or a restored connection)
  return { messages, bubbles, isOpen, unread, lastMessage, open, close, setHistory: setMessages };
}
