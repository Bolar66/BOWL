import type { Happening } from '../../../../shared/lastCard';
import { createClock } from '../clock';
import type { Room, Step } from './rooms';

// Last Card: the clock of a room (games/clock.ts). game.ts tells what happens in each step.
export const clock = createClock<Room, Step>();

// The waits in milliseconds. In a module of its own, so that the tests can play a whole game in seconds.
export const TIMING = {
  // The cards are dealt one at a time, and the first card is turned
  deal: 1_600,
  dealEach: 170,
  // The time to decide, and at least this much after drawing a card that may be thrown
  turn: 20_000,
  drawn: 8_000,
  // The turn of somebody who has just left
  away: 8_000,
  // How long a bot thinks: from this, and at most this much more
  bot: 1_200,
  botMore: 1_000,
  // Somebody has one card and did not say it: the others have at least this long to notice
  notice: 2_600,
  // The cards left are counted: after a round, and after the last one
  round: 9_000,
  last: 5_000,
  // How long the players watch each thing that happens, before the next player goes on
  // (and each card after the sixth, when somebody draws until one fits)
  showEach: 150,
  show: { open: 0, throw: 450, draw: 500, skip: 650, reverse: 550, doubt: 1_500, said: 300, caught: 900 } satisfies Record<Happening['kind'], number> as Record<Happening['kind'], number>,
};
