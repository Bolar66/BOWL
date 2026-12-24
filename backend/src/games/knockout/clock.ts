import { createClock } from '../clock';
import type { Room, Step } from './rooms';

// Knockout: the clock of a cup (games/clock.ts). cup.ts tells what happens in each step.
export const clock = createClock<Room, Step>();

// The waits of a cup in milliseconds. In a module of its own, so that the tests can play a whole cup in seconds. The others
// are waiting for their own match, so nothing here is long.
export const TIMING = {
  // The names are drawn from the bowl one by one
  draw: 1_400,
  drawEach: 450,
  // Before a match: the time to guess, the shortest time to see who play, and the moment after the last guess
  guess: 12_000,
  look: 4_500,
  guessed: 1_200,
  // The time to pick a hand: in the first round of a match, and in the rest
  first: 10_000,
  later: 7_000,
  // Both have picked, or both are bots
  settle: 350,
  bots: 1_300,
  // How long a round is on the table: a draw, a win, and the one that decided the match or the cup
  drawn: 2_000,
  won: 3_200,
  through: 4_200,
  champion: 5_000,
};
