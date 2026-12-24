import { createClock } from '../clock';
import type { Room, Step } from './rooms';

// Shuffleboard: the clock of a room (games/clock.ts). game.ts tells what happens in each step.
export const clock = createClock<Room, Step>();

// The waits of a game in milliseconds. In a module of its own, so that the tests can play a whole game in seconds.
export const TIMING = {
  // The time to throw in a game between friends. Nobody waits in a game against Otto, so it has no clock.
  turn: 30_000,
  // A throw sent at the last moment still has time to arrive
  grace: 800,
  // The clock starts when the device of the player has shown the throw before. A device that never tells is not waited for
  // longer than this. After a round the points are counted as well.
  show: 20_000,
  showRound: 35_000,
  // Otto throws for a player who has left. The first time it waits for the whole turn, because the player may come back.
  missing: 5_000,
};
