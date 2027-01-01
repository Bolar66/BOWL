import type { AvatarData } from '../Avatar';

// What the rooms of the card games have in common on a device. The server tells everybody the room at every change
// (backend/src/games/cardRooms.ts).

export interface CardPlayer extends AvatarData { isBot: boolean; connected: boolean }

// What every table has, whatever is played on it
export interface CardTable {
  seats: number[];
  turn: number | null;
  scores: Record<number, number>;
  news: readonly { n: number }[];
  // The players who do not answer: the game plays their cards until they are back
  helped: number[];
  clock: { totalMs: number; remainingMs: number } | null;
}

export interface CardRoomInfo<Phase extends string = string, Settings = object, Table extends CardTable = CardTable> {
  roomCode: string;
  hostId: number;
  // Against bots only
  solo: boolean;
  phase: Phase;
  settings: Settings;
  players: CardPlayer[];
  // Games won in this room
  wins: Record<number, number>;
  game: Table | null;
  paused: { byName: string; byRestart?: boolean; ready: number[]; total: number; goOnInMs: number | null } | null;
}

// The room on this device: what only this player sees, and the end of the present turn in the time of the device
export type OnDevice<Info, Own> = Info & {
  mine: Own | null;
  endsAt: number | null;
  // Things happened while the page watched, so they are shown moving
  live: boolean;
};

// A player who has left the room still has a seat in the game
export const playerIn = (room: { players: CardPlayer[] }, userId: number): CardPlayer =>
  room.players.find(p => p.userId === userId) ?? { userId, username: 'Somebody', isBot: false, connected: false };

// The others in the order in which they sit, beginning on the left of the player
export function othersAround(seats: readonly number[], myId: number): number[] {
  const mine = seats.indexOf(myId);
  return [...seats.slice(mine + 1), ...seats.slice(0, Math.max(0, mine))];
}

// What a player seems to say, or what happens to them, beside their name
export interface Note { n: number; who: number; text: string; loud: boolean }

// A bot has a robot's face in the picture
export const withFace = (player: CardPlayer) => (player.isBot ? { ...player, avatarEmoji: '🤖' } : player);

export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
