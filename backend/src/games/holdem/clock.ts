import { createClock } from '../clock';
import type { Room, Step } from './rooms';

// Texas hold'em: the clock of a room (games/clock.ts). game.ts tells what happens in each step.
export const clock = createClock<Room, Step>();

// The waits in milliseconds. In a module of its own, so that the tests can play a whole game in seconds.
export const TIMING = {
  // The blinds are paid and the cards are dealt one at a time
  deal: 900,
  dealEach: 150,
  // The time to decide, and the turn of somebody who has just left
  bet: 30_000,
  away: 6_000,
  // The game checks or folds for somebody who is not here
  helped: 700,
  // How long a bot thinks: from this, and at most this much more. A big decision takes longer.
  bot: 900,
  botMore: 1_300,
  botHard: 900,
  // The bets go to the pot, and the new shared cards are looked at before the first decision
  collect: 900,
  look: 900,
  // The same when nobody can bet any more, and before the last card
  runOut: 1_700,
  river: 2_400,
  // The opened hands are seen before the pot is given, and then the result
  show: 1_800,
  won: 5_000,
  fold: 2_600,
};
