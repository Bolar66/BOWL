import type { Room } from './rooms';

// Trivia quiz: the clock of a room. Every timed step goes through schedule, so that a pause can stop and resume it.

export function schedule(room: Room, fn: () => void, ms: number) {
  clearTimeout(room.timer);
  room.scheduled = { fn, dueAt: Date.now() + ms };
  room.timer = setTimeout(() => { room.scheduled = null; fn(); }, ms);
}

export function stopClock(room: Room) {
  clearTimeout(room.timer);
  room.scheduled = null;
  room.paused = null;
}
