import { createClock } from '../clock';
import type { Room, Step } from './rooms';

// 52: the clock of a room (games/clock.ts). game.ts tells what happens in each step.
export const clock = createClock<Room, Step>();

// The waits in milliseconds. In a module of its own, so that the tests can play a whole game in seconds.
export const TIMING = {
  // The cards are dealt one at a time
  deal: 700,
  dealEach: 190,
  // The time to choose the cards to change, and how soon the cards are given when everybody has chosen
  swap: 30_000,
  chosen: 700,
  // The new cards are looked at before the first player tells something
  look: 1_700,
  // The time to tell or hide a hand, and to play a card
  tell: 15_000,
  play: 20_000,
  // The turn of somebody who has just left
  away: 6_000,
  // How long a bot thinks: from this, and at most this much more
  bot: 750,
  botMore: 700,
  // The game passes for a person with nothing to tell, about as slowly as somebody who presses the button themself
  pass: 1_100,
  passMore: 2_200,
  // The players tell each other more, one at a time
  say: 1_250,
  // A full trick is seen, and it is taken away
  trick: 1_300,
  taken: 700,
  // The points of a round are told
  score: 3_000,
  // The hands are open at the end of a deal, and after a straight flush
  best: 7_500,
};
