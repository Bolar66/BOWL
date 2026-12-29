import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { CardRoomInfo, CardTable, OnDevice } from '../components/cards/types';
import type { ChatMessage } from '../constants/chat';
import { useAuth } from '../context/AuthContext';
import { liveConnection } from './liveConnection';
import { keepSteady, type Sent } from './steadyConnection';

// Older news is shown without its sounds and movements
const LATE_MS = 1_500;
// What has happened is told beside the players for this long, although the next message comes sooner
export const RECENT_MS = 2_400;

type NewsOf<Info extends CardRoomInfo> = NonNullable<Info['game']>['news'][number];
export interface Recent<News> { item: News; at: number }

export interface CardGame<Info extends CardRoomInfo, Own> {
  namespace: '/last-card' | '/fifty-two' | '/holdem';
  // The beginning of the names of the messages
  prefix: 'lc' | 'ft' | 'he';
  // What a change sounds and feels like. fresh has only the things that have not been heard yet.
  play: (before: OnDevice<Info, Own>, now: OnDevice<Info, Own>, fresh: readonly NewsOf<Info>[], myId: number) => void;
}

// The connection to a room of a card game. The server tells the whole state of the game at every change, so the view is always
// the latest message. Game is the same object on every render.
export function useCardRoom<Client extends Socket, Info extends CardRoomInfo, Own>(roomCode: string | undefined, { namespace, prefix, play }: CardGame<Info, Own>) {
  type Room = OnDevice<Info, Own>;
  type News = NewsOf<Info>;
  // Everybody gets the same message about the room, and only the player gets the own cards in it. A message about somebody who
  // came or left does not have them.
  type RoomMessage = Info & Sent & { mine?: Own | null };
  const { token, user, logout } = useAuth();
  const signedIn = !!token;
  const myId = user?.id ?? 0;
  const [socket, setSocket] = useState<Client | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  // What has happened since the message before, and a little longer
  const [fresh, setFresh] = useState<readonly News[]>([]);
  const [recent, setRecent] = useState<readonly Recent<News>[]>([]);
  // The chat so far; null until the room has been joined
  const [history, setHistory] = useState<ChatMessage[] | null>(null);
  const [rejected, setRejected] = useState('');
  const [connected, setConnected] = useState(true);
  const latest = useRef<Room | null>(null);
  // Nothing may happen for a long time, for example while the player thinks. What was said goes away all the same.
  useEffect(() => {
    if (recent.length === 0) return;
    const timer = setTimeout(() => setRecent(old => old.filter(({ at }) => Date.now() - at < RECENT_MS)), recent[0]!.at + RECENT_MS - Date.now());
    return () => clearTimeout(timer);
  }, [recent]);

  useEffect(() => {
    if (!signedIn || !roomCode) return;
    const live = liveConnection(namespace, logout);
    const s = live.socket as Socket;
    const joinRoom = () => { s.emit(`${prefix}:join`, { roomCode }); };
    const steady = keepSteady(s, (silence, answer) => { s.timeout(silence).emit(`${prefix}:time`, answer); }, joinRoom);

    const show = (message: RoomMessage, watched: boolean) => {
      const before = latest.current;
      const { at, mine, ...rest } = message;
      const info = rest as unknown as Info;
      const table: CardTable | null = info.game;
      const now: Room = {
        ...info,
        mine: mine === undefined ? before?.mine ?? null : mine,
        endsAt: table?.clock && !info.paused ? Date.now() - steady.ageOf({ at }) + table.clock.remainingMs : null,
        live: watched && !!before && steady.ageOf({ at }) < LATE_MS && !document.hidden,
      };
      const seen = before?.game?.news[before.game.news.length - 1]?.n ?? 0;
      const news = (now.live ? table?.news.filter(item => item.n > seen) ?? [] : []) as News[];
      latest.current = now;
      setRoom(now);
      setFresh(news);
      const happened = Date.now();
      setRecent(old => (now.live ? [...old.filter(({ at: since }) => happened - since < RECENT_MS), ...news.map(item => ({ item, at: happened }))] : []));
      if (now.live) play(before!, now, news, myId);
    };

    s.on('connect', () => { setConnected(true); joinRoom(); });
    s.on('disconnect', () => setConnected(false));
    s.on(`${prefix}:joinRejected`, ({ message }: { message: string }) => setRejected(message));
    s.on(`${prefix}:state`, ({ chat, ...message }: RoomMessage & { chat?: ChatMessage[] }) => { setHistory(chat ?? []); show(message as unknown as RoomMessage, false); });
    s.on(`${prefix}:room`, (message: RoomMessage) => show(message, true));
    live.open();
    // Creating the socket is the state of an external system; it is stored so that the page can send messages
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSocket(s as Client);
    return () => {
      steady.stop();
      latest.current = null;
      s.emit(`${prefix}:leave`);
      live.close();
    };
  }, [signedIn, roomCode, logout, myId, namespace, prefix, play]);

  return { socket, room, fresh, recent, history, rejected, connected };
}
export type LiveCardRoom<Client extends Socket, Info extends CardRoomInfo, Own> = ReturnType<typeof useCardRoom<Client, Info, Own>>;
