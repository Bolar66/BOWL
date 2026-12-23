import { useCallback, useEffect, useRef, useState } from 'react';
import type { BubbleData } from '../components/ChatBubble';
import { BUBBLE_MS, EMOTE_BUBBLE_MS, isBigEmoji, type ChatMessage } from '../constants/chat';
import { sfx } from '../constants/sound';

// Only listening to chat messages is needed from the socket, so the same hook works for the connections of
// both games
interface ChatSource {
  on(event: 'chat:message', listener: (message: ChatMessage) => void): unknown;
  on(event: 'chat:slowdown', listener: () => void): unknown;
  off(event: 'chat:message', listener: (message: ChatMessage) => void): unknown;
  off(event: 'chat:slowdown', listener: () => void): unknown;
}

const HISTORY_LENGTH = 30;
export const SLOWDOWN_NOTICE_MS = 2500;

// The chat of a game room: message history, bubbles next to the profile pictures and unread messages
export function useRoomChat(socket: ChatSource | null, myUserId: number | undefined) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [bubbles, setBubbles] = useState<Record<number, BubbleData>>({});
  const [isOpen, setIsOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  // The server left a message out, because there were too many of them in a short time
  const [notice, setNotice] = useState('');
  // Read in a socket handler, so it is kept up to date in a ref
  const isOpenRef = useRef(false);
  useEffect(() => { isOpenRef.current = isOpen; }, [isOpen]);
  // The latest message that this page has; null until the room has been joined
  const newestRef = useRef<number | null>(null);

  useEffect(() => {
    if (!socket) return;
    function onMessage(m: ChatMessage) {
      const big = isBigEmoji(m);
      newestRef.current = m.id;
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
    let noticeTimer: ReturnType<typeof setTimeout> | undefined;
    function onSlowdown() {
      setNotice('Slow down a little. Too many messages in a short time.');
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => setNotice(''), SLOWDOWN_NOTICE_MS);
    }
    socket.on('chat:message', onMessage);
    socket.on('chat:slowdown', onSlowdown);
    return () => {
      clearTimeout(noticeTimer);
      socket.off('chat:message', onMessage);
      socket.off('chat:slowdown', onSlowdown);
    };
  }, [socket, myUserId]);

  // Opening and closing mark the messages as read
  const open = useCallback(() => { setIsOpen(true); setUnread(0); }, []);
  const close = useCallback(() => { setIsOpen(false); setUnread(0); }, []);

  // The history that comes with the state of the room, on joining or when a lost connection is back. What the others wrote
  // during the break is unread.
  const setHistory = useCallback((history: ChatMessage[]) => {
    const newest = newestRef.current;
    newestRef.current = Math.max(newest ?? 0, history[history.length - 1]?.id ?? 0);
    setMessages(history);
    if (newest === null || isOpenRef.current) return;
    const missed = history.filter(m => m.id > newest && m.userId !== myUserId && !m.emote).length;
    if (missed > 0) setUnread(n => n + missed);
  }, [myUserId]);

  const last = messages[messages.length - 1];
  const lastMessage = last ? { name: last.userId === myUserId ? 'You' : last.username, text: last.text } : null;

  return { messages, bubbles, isOpen, unread, notice, lastMessage, open, close, setHistory };
}
