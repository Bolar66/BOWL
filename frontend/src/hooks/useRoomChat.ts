import { useCallback, useEffect, useRef, useState } from 'react';
import type { BubbleData } from '../components/ChatBubble';
import { BUBBLE_MS, EMOTE_BUBBLE_MS, isBigEmoji, type ChatMessage } from '../constants/chat';
import { sfx } from '../constants/sound';

// Socketista tarvitaan vain chat-viestien kuuntelu, joten sama hook käy molempien pelien yhteyksille
interface ChatSource {
  on(event: 'chat:message', listener: (message: ChatMessage) => void): unknown;
  off(event: 'chat:message', listener: (message: ChatMessage) => void): unknown;
}

const HISTORY_LENGTH = 30;

// Pelihuoneen chat: viestihistoria, profiilikuvien vieressä näkyvät kuplat ja lukemattomat viestit
export function useRoomChat(socket: ChatSource | null, myUserId: number | undefined) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [bubbles, setBubbles] = useState<Record<number, BubbleData>>({});
  const [isOpen, setIsOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  // Luetaan socket-käsittelijässä, joten pidetään ajan tasalla refissä
  const isOpenRef = useRef(false);
  useEffect(() => { isOpenRef.current = isOpen; }, [isOpen]);

  useEffect(() => {
    if (!socket) return;
    function onMessage(m: ChatMessage) {
      const big = isBigEmoji(m);
      setMessages(prev => [...prev.slice(-(HISTORY_LENGTH - 1)), m]);
      setBubbles(prev => ({ ...prev, [m.userId]: { id: m.id, text: m.text, emote: big } }));
      // Kupla häviää hetken päästä, ellei samalta pelaajalta tullut sillä välin uutta viestiä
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

  // Avaaminen ja sulkeminen merkitsevät viestit luetuiksi
  const open = useCallback(() => { setIsOpen(true); setUnread(0); }, []);
  const close = useCallback(() => { setIsOpen(false); setUnread(0); }, []);

  const last = messages[messages.length - 1];
  const lastMessage = last ? { name: last.userId === myUserId ? 'Sinä' : last.username, text: last.text } : null;

  // setHistory: huoneen tilan mukana tullut viestihistoria (liittyminen ja yhteyden palautuminen)
  return { messages, bubbles, isOpen, unread, lastMessage, open, close, setHistory: setMessages };
}
