import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { Side } from '../../../shared/knockout';
import type { KnockoutClientEvents, UntypedEvents } from '../../../shared/socketEvents';
import type { CupRoom, CupRoomInfo } from '../components/knockout/types';
import { playCup } from '../components/knockout/sounds';
import type { ChatMessage } from '../constants/chat';
import { haptic } from '../constants/players';
import { sfx } from '../constants/sound';
import { useAuth } from '../context/AuthContext';
import { liveConnection } from './liveConnection';
import { keepSteady, type Sent } from './steadyConnection';

type KnockoutSocket = Socket<UntypedEvents, KnockoutClientEvents>;
// What the player has chosen, and in which round
interface Pick { match: number; round: number; symbol: string }
interface Guess { match: number; side: Side }

// Older news is shown without its sounds
const LATE_MS = 900;

// The connection to a knockout room. The server tells the whole state of the cup at every change, so the view is always the
// latest message. Only the own pick and guess are kept here, because the server does not tell them to the others.
export function useKnockoutRoom(roomCode: string | undefined) {
  const { token, user, logout } = useAuth();
  const signedIn = !!token;
  const myId = user?.id ?? 0;
  const [socket, setSocket] = useState<KnockoutSocket | null>(null);
  const [room, setRoom] = useState<CupRoom | null>(null);
  // The chat so far; null until the room has been joined
  const [history, setHistory] = useState<ChatMessage[] | null>(null);
  const [rejected, setRejected] = useState('');
  const [connected, setConnected] = useState(true);
  const pick = useRef<Pick | null>(null);
  const guess = useRef<Guess | null>(null);
  const latest = useRef<CupRoom | null>(null);

  // The own choices belong to one match, or to one round of it
  const show = useCallback((info: Omit<CupRoom, 'myGuess' | 'myPick'>) => {
    const { match, round } = info.cup;
    if (match === null || info.phase === 'draw') { pick.current = null; guess.current = null; }
    const next: CupRoom = {
      ...info,
      myGuess: guess.current && guess.current.match === match ? guess.current.side : null,
      myPick: pick.current && pick.current.match === match && pick.current.round === round ? pick.current.symbol : null,
    };
    latest.current = next;
    setRoom(next);
    return next;
  }, []);

  useEffect(() => {
    if (!signedIn || !roomCode) return;
    const live = liveConnection('/knockout', logout);
    const s: KnockoutSocket = live.socket;
    const joinRoom = () => { s.emit('ko:join', { roomCode }); };
    const steady = keepSteady(s, (silence, answer) => { s.timeout(silence).emit('ko:time', answer); }, joinRoom);
    const read = ({ at, ...info }: CupRoomInfo & Sent) => {
      const { clock } = info.cup;
      return { ...info, endsAt: clock && !info.paused ? Date.now() - steady.ageOf({ at }) + clock.remainingMs : null };
    };

    s.on('connect', () => { setConnected(true); joinRoom(); });
    s.on('disconnect', () => setConnected(false));
    s.on('ko:joinRejected', ({ message }: { message: string }) => setRejected(message));
    s.on('ko:state', ({ mine, chat, ...info }: CupRoomInfo & Sent & { mine: { guess: Side | null; pick: string | null }; chat?: ChatMessage[] }) => {
      setHistory(chat ?? []);
      const { match, round } = info.cup;
      // A choice that the server does not know was lost on the way
      if (mine.pick === null && info.phase === 'pick' && pick.current?.match === match && pick.current?.round === round) s.emit('ko:pick', pick.current!);
      else if (mine.pick !== null) pick.current = { match: match!, round, symbol: mine.pick };
      if (mine.guess === null && info.phase === 'break' && guess.current?.match === match) s.emit('ko:guess', guess.current!);
      else if (mine.guess !== null) guess.current = { match: match!, side: mine.guess };
      show(read(info));
    });
    s.on('ko:room', (message: CupRoomInfo & Sent) => {
      const before = latest.current;
      const now = show(read(message));
      if (before && steady.ageOf(message) < LATE_MS && !document.hidden) playCup(before, now, myId);
    });
    live.open();
    // Creating the socket is the state of an external system; it is stored so that the page can send messages
    setSocket(s);
    return () => {
      steady.stop();
      latest.current = null;
      s.emit('ko:leave');
      live.close();
    };
  }, [signedIn, roomCode, logout, myId, show]);

  const sendPick = useCallback((symbol: string) => {
    const now = latest.current;
    if (!now || now.cup.match === null || now.myPick !== null) return;
    pick.current = { match: now.cup.match, round: now.cup.round, symbol };
    haptic(15);
    sfx.pick();
    socket?.emit('ko:pick', pick.current);
    show(now);
  }, [socket, show]);

  // A guess can be changed until the match begins
  const sendGuess = useCallback((side: Side) => {
    const now = latest.current;
    if (!now || now.cup.match === null || now.myGuess === side) return;
    guess.current = { match: now.cup.match, side };
    haptic(15);
    sfx.pick();
    socket?.emit('ko:guess', guess.current);
    show(now);
  }, [socket, show]);

  return { socket, room, history, rejected, connected, sendPick, sendGuess };
}
