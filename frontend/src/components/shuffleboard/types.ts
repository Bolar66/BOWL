import type { ShuffleboardResult, ShuffleboardSettings, TableState, Team, Thrown, TurnClock } from '../../../../shared/shuffleboard';
import type { ChatMessage } from '../../constants/chat';
import type { AvatarData } from '../Avatar';

export interface TablePlayer extends AvatarData { connected: boolean }

export interface TableRoomInfo {
  roomCode: string;
  hostId: number;
  solo: boolean;
  phase: 'lobby' | 'playing' | 'over';
  settings: ShuffleboardSettings;
  // Who plays on each side. Null = Otto.
  teams: [number, number | null];
  players: TablePlayer[];
  paused: { byName: string; byRestart?: boolean; ready: number[]; total: number; goOnInMs: number | null } | null;
}

export interface TableSnapshot extends TableRoomInfo {
  table: TableState;
  turn: TurnClock | null;
  over: ShuffleboardResult | null;
  chat: ChatMessage[];
}

// The time of a turn on the clock of this device (performance.now)
export interface TurnTime { index: number; endsAt: number; timeMs: number }

export interface TableRoomView {
  room: TableRoomInfo;
  // The table before the next throw. The picture may still be showing the last one.
  table: TableState;
  turn: TurnTime | null;
  over: ShuffleboardResult | null;
}

// What the 3D table has to know. sync: start again from the present moment.
export type TableEvent =
  | { type: 'sync' | 'started' | 'lobby' }
  | { type: 'thrown'; thrown: Thrown }
  | { type: 'aim'; index: number; x: number; y: number }
  | { type: 'over'; over: ShuffleboardResult };
export type TableEventListener = (event: TableEvent, view: TableRoomView) => void;

// The bot has the blue weights
export const OTTO: AvatarData = { userId: -1, username: 'Otto', isBot: true, avatarEmoji: '🐼', avatarColor: '#1E86F5' };

export const teamOf = (room: TableRoomInfo, userId: number): Team => (room.teams[1] === userId ? 1 : 0);
export function playerOf(room: TableRoomInfo, team: Team): AvatarData {
  const id = room.teams[team];
  if (id === null) return OTTO;
  return room.players.find(p => p.userId === id) ?? { userId: id, username: 'Your friend' };
}
