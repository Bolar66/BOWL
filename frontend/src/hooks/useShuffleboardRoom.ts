import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { ShuffleboardResult, Shot, TableState, Thrown, TurnClock } from '../../../shared/shuffleboard';
import type { ShuffleboardClientEvents, UntypedEvents } from '../../../shared/socketEvents';
import type { TableEvent, TableEventListener, TableRoomInfo, TableRoomView, TableSnapshot, TurnTime } from '../components/shuffleboard/types';
import type { ChatMessage } from '../constants/chat';
import { useAuth } from '../context/AuthContext';
import { OFFLINE_ROOM, offlineTable } from '../offline/table';
import { liveConnection } from './liveConnection';
import { keepSteady, type Sent } from './steadyConnection';

export type ShuffleboardSocket = Socket<UntypedEvents, ShuffleboardClientEvents>;

// The connection to a shuffleboard room and the state of the game. The server counts a throw at once, and the 3D table
// shows it in its own time, so the table listens to the events one by one.
export function useShuffleboardRoom(roomCode: string | undefined) {
  const { token, user, logout } = useAuth();
  const signedIn = !!token;
  // Without a connection the player sits at a table inside the browser
  const latestUser = useRef(user);
  useEffect(() => { latestUser.current = user; }, [user]);
  const [socket, setSocket] = useState<ShuffleboardSocket | null>(null);
  const [view, setView] = useState<TableRoomView | null>(null);
  // The chat so far; null until the room has been joined
  const [history, setHistory] = useState<ChatMessage[] | null>(null);
  const [rejected, setRejected] = useState('');
  const [connected, setConnected] = useState(true);
  const latest = useRef<TableRoomView | null>(null);
  const listeners = useRef(new Set<TableEventListener>());
  // The own throw that the server has not told about yet. It is sent again if the connection was lost on the way, or if the
  // game was paused at the same moment.
  const pending = useRef<{ index: number; shot: Shot } | null>(null);

  // A new listener starts from the present moment
  const subscribe = useCallback((listener: TableEventListener) => {
    listeners.current.add(listener);
    if (latest.current) listener({ type: 'sync' }, latest.current);
    return () => { listeners.current.delete(listener); };
  }, []);

  useEffect(() => {
    if (!signedIn || !roomCode) return;
    const me = latestUser.current;
    const live = roomCode === OFFLINE_ROOM && me ? offlineTable({ ...me, userId: me.id }) : liveConnection('/shuffleboard', logout);
    const s: ShuffleboardSocket = live.socket;
    const joinRoom = () => { s.emit('sb:join', { roomCode }); };
    const steady = keepSteady(s, (silence, answer) => { s.timeout(silence).emit('sb:time', answer); }, joinRoom);

    const timeOf = (turn: TurnClock | null, message: Sent): TurnTime | null =>
      turn && { index: turn.index, timeMs: turn.timeMs, endsAt: (steady.sentAt(message) ?? performance.now()) + turn.remainingMs };
    const update = (change: Partial<TableRoomView>, event?: TableEvent) => {
      if (!latest.current) return;
      const next = { ...latest.current, ...change };
      latest.current = next;
      setView(next);
      if (event) for (const listener of listeners.current) listener(event, next);
    };
    // Returns whether the own throw is still waiting for its turn
    const sendAgain = (index: number) => {
      const own = pending.current;
      if (own?.index === index) { s.emit('sb:throw', own); return true; }
      pending.current = null;
      return false;
    };

    s.on('connect', () => { setConnected(true); joinRoom(); });
    s.on('disconnect', () => setConnected(false));
    s.on('sb:joinRejected', ({ message }: { message: string }) => setRejected(message));
    s.on('sb:state', ({ table, turn, over, chat, ...room }: TableSnapshot & Sent) => {
      setHistory(chat ?? []);
      const before = latest.current;
      const now: TableRoomView = { room, table, turn: timeOf(turn, room), over };
      latest.current = now;
      const waits = sendAgain(table.index);
      // After a short break nothing has happened, and the table goes on from where it was
      const same = before?.table.index === table.index && before.room.phase === room.phase;
      update({}, waits || (same && room.phase === 'playing') ? undefined : { type: 'sync' });
    });
    s.on('sb:room', (room: TableRoomInfo) => {
      const before = latest.current?.room.phase;
      if (room.phase === 'lobby' && before !== 'lobby') {
        pending.current = null;
        update({ room, turn: null, over: null }, { type: 'lobby' });
      } else update({ room });
    });
    s.on('sb:started', ({ table }: { table: TableState }) => {
      pending.current = null;
      update({ table, turn: null, over: null }, { type: 'started' });
    });
    s.on('sb:turn', (message: { turn: TurnClock } & Sent) => update({ turn: timeOf(message.turn, message) }));
    s.on('sb:resumed', (message: { turn: TurnClock | null } & Sent) => {
      update({ turn: timeOf(message.turn, message) });
      if (latest.current) sendAgain(latest.current.table.index);
    });
    s.on('sb:thrown', (thrown: Thrown) => {
      if (pending.current && pending.current.index <= thrown.index) pending.current = null;
      const { table } = latest.current ?? {};
      if (!table) return;
      update({ turn: null, table: thrown.next ?? { ...table, index: thrown.index + 1, stones: thrown.stones } }, { type: 'thrown', thrown });
    });
    s.on('sb:aim', (aim: { index: number; x: number; y: number }) => update({}, { type: 'aim', ...aim }));
    s.on('sb:over', (over: ShuffleboardResult) => update({ over, turn: null }, { type: 'over', over }));
    live.open();
    // Creating the socket is the state of an external system; it is stored so that the page can send messages
    setSocket(s);
    return () => {
      steady.stop();
      latest.current = null;
      pending.current = null;
      s.emit('sb:leave');
      live.close();
    };
  }, [signedIn, roomCode, logout]);

  const throwWeight = useCallback((index: number, shot: Shot) => {
    pending.current = { index, shot };
    socket?.emit('sb:throw', { index, shot });
  }, [socket]);

  return { socket, view, history, rejected, connected, subscribe, throwWeight };
}
