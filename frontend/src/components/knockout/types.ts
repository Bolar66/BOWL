import type { KnockoutPhase, KnockoutSettings, KnockoutView, Side } from '../../../../shared/knockout';
import type { AvatarData } from '../Avatar';

export interface CupPlayer extends AvatarData { isBot: boolean; connected: boolean }

// What the server tells everybody at every change (games/knockout/rooms.ts)
export interface CupRoomInfo {
  roomCode: string;
  hostId: number;
  phase: KnockoutPhase;
  settings: KnockoutSettings;
  players: CupPlayer[];
  // Cups won in this room
  cups: Record<number, number>;
  cup: KnockoutView;
  paused: { byName: string; byRestart?: boolean; ready: number[]; total: number; goOnInMs: number | null } | null;
}

// The view of the room on this device: the end of the present phase in the time of the device, and what only this player knows
export interface CupRoom extends CupRoomInfo {
  endsAt: number | null;
  myGuess: Side | null;
  myPick: string | null;
}

// A player who has left the room is still in the bracket
export const playerIn = (room: CupRoomInfo, userId: number): CupPlayer =>
  room.players.find(p => p.userId === userId) ?? { userId, username: 'Somebody', isBot: false, connected: false };
