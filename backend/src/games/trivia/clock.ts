import { createClock } from '../clock';
import type { Room, Step } from './rooms';

// Trivia quiz: the clock of a room (games/clock.ts). game.ts tells what happens in each step.
export const clock = createClock<Room, Step>();
