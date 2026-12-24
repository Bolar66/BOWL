import type { Socket } from 'socket.io-client';
import { think } from '../../../shared/otto';
import {
  isPossible, newTable, newTallies, resultOf, throwOn, WEIGHTS,
  type ShuffleboardResult, type ShuffleboardSettings, type Shot, type TableState, type Tally, type Team,
} from '../../../shared/shuffleboard';
import type { AvatarData } from '../components/Avatar';
import type { TableRoomInfo } from '../components/shuffleboard/types';
import type { LiveConnection } from '../hooks/liveConnection';

// Shuffleboard against Otto without a connection. This is a small server inside the browser: it takes the same messages as
// the real one and answers with the same messages, so the room and the table do not know the difference. The rules and Otto
// are the same code as on the server (shared/shuffleboard.ts and shared/otto.ts).

// The address of the room. The codes of real rooms have four characters.
export const OFFLINE_ROOM = 'offline';

type Listener = (data?: unknown) => void;
type Messages = Record<string, (data: never) => void>;

// Otto thinks in short pieces, so that the picture does not stop
const SLICE_MS = 6;
const breath = () => new Promise(done => { setTimeout(done); });

// The settings of the last game are kept as long as the app is open
let settings: ShuffleboardSettings = { target: 7, level: 'easy' };

export function offlineTable(player: AvatarData & { userId: number }): LiveConnection {
  const listeners = new Map<string, Set<Listener>>();
  let open = false;
  let phase: TableRoomInfo['phase'] = 'lobby';
  let paused: TableRoomInfo['paused'] = null;
  let table: TableState = newTable(0, -1);
  let tally: [Tally, Tally] = newTallies();
  let over: ShuffleboardResult | null = null;
  // Otto is choosing the throw with this number
  let thinking: number | null = null;

  // The player has the first side and Otto the second one
  const me: Team = 0;
  const room = (): TableRoomInfo => ({
    roomCode: OFFLINE_ROOM, hostId: player.userId, solo: true, phase, settings, teams: [player.userId, null], paused,
    players: [{ ...player, connected: true }],
  });
  // Like messages from a server, these come after the code that caused them has finished
  const tell = (event: string, data?: object) => {
    queueMicrotask(() => { if (open) for (const listener of [...(listeners.get(event) ?? [])]) listener(data && { ...data, at: Date.now() }); });
  };
  const tellRoom = () => tell('sb:room', room());

  function throwWeight(shot: Shot, byOtto: boolean) {
    const next = throwOn(table, tally, shot, settings.target, byOtto);
    ({ table, tally } = next);
    tell('sb:thrown', next.thrown);
    if (next.thrown.next) { void ottoThrows(); return; }
    phase = 'over';
    over = resultOf(table, tally);
    tellRoom();
    tell('sb:over', over);
  }

  async function ottoThrows() {
    if (table.team === me || thinking === table.index) return;
    const { index } = table;
    thinking = index;
    const thoughts = think(table.stones, table.team, WEIGHTS * 2 - table.stones.length, settings.level);
    let shot: Shot | null = null;
    for (let since = performance.now(); !shot;) {
      const { done, value } = thoughts.next();
      if (done) shot = value;
      else if (performance.now() - since > SLICE_MS) { await breath(); since = performance.now(); }
    }
    if (thinking !== index) return;
    thinking = null;
    // During a pause the table stands still. Otto thinks again after it.
    if (open && phase === 'playing' && !paused && table.index === index) throwWeight(shot, true);
  }

  const messages: Messages = {
    'sb:join': () => tell('sb:state', { ...room(), table, turn: null, over, chat: [] }),
    'sb:settings': (data: { settings: Partial<ShuffleboardSettings> }) => {
      if (phase === 'playing') return;
      settings = { ...settings, ...data.settings };
      tellRoom();
    },
    'sb:start': () => {
      if (phase === 'playing') return;
      phase = 'playing';
      table = newTable(Math.random() < 0.5 ? 0 : 1, table.index + 1);
      tally = newTallies();
      over = null;
      tellRoom();
      tell('sb:started', { table });
      void ottoThrows();
    },
    'sb:throw': ({ index, shot }: { index: number; shot: Shot }) => {
      if (phase === 'playing' && !paused && index === table.index && table.team === me && isPossible(shot)) throwWeight(shot, false);
    },
    'sb:pause': () => {
      if (phase !== 'playing' || paused) return;
      paused = { byName: player.username, ready: [], total: 1, goOnInMs: null };
      tellRoom();
    },
    'sb:ready': ({ ready }: { ready: boolean }) => {
      if (!paused || !ready) return;
      paused = null;
      tellRoom();
      tell('sb:resumed', { turn: null });
      void ottoThrows();
    },
    'sb:toLobby': () => {
      phase = 'lobby';
      paused = null;
      over = null;
      tellRoom();
    },
    'sb:leave': () => { phase = 'lobby'; },
  };

  const socket = {
    connected: false,
    active: true,
    io: { engine: { readyState: 'open', close: () => {} } },
    on: (event: string, listener: Listener) => { listeners.set(event, (listeners.get(event) ?? new Set()).add(listener)); return socket; },
    off: (event: string, listener: Listener) => { listeners.get(event)?.delete(listener); return socket; },
    emit: (event: string, data?: unknown) => { messages[event]?.(data as never); return socket; },
    // The clock of this server is the one of the device
    timeout: () => ({ emit: (_event: string, answer: (err: Error | null, now: number) => void) => { queueMicrotask(() => answer(null, Date.now())); } }),
  };

  return {
    socket: Object.assign(socket, { volatile: socket }) as unknown as Socket,
    open: () => { open = true; socket.connected = true; tell('connect'); },
    close: () => { open = false; socket.connected = false; },
  };
}
