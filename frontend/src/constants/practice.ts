import type { Hand, Look, Outcome, PracticeReply } from '../../../shared/mind';
import type { Mood } from '../components/BowlFace';
import { SYMBOL_INFO } from './symbols';

// What the bowl of the practice game says
export interface Line { text: string; small?: string }

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const hand = (h: Hand) => SYMBOL_INFO[h]!.label;

const FIRST = ['Hello! I don’t know you yet.', 'A new mind. Let’s see.'];
const LEARNING = ['Still learning you.', 'Hmm. Interesting.', 'I have a feeling…'];
const SURE = ['I know what comes next.', 'Go on, surprise me.', 'My hand is locked. Yours?', 'You are thinking about it. Don’t.'];

function reason({ at, rounds }: Look): string {
  if (at === 'favourite') return 'It’s your favourite.';
  const last = (word: string) => (rounds === 1 ? `the last ${word}` : `the last ${rounds} ${word}s`);
  if (at === 'hands') return `I looked at your ${rounds === 1 ? 'last hand' : `last ${rounds} hands`}.`;
  if (at === 'results') return `I looked at how ${last('round')} went.`;
  return `I looked at both hands of ${last('round')}.`;
}

export const firstLine = (): Line => ({ text: pick(FIRST) });
// Now and then before a round
export const waitingLine = (sure: boolean): Line => ({ text: pick(sure ? SURE : LEARNING) });

export const moodAfter: Record<Outcome, Mood> = { loss: 'glad', win: 'sad', draw: 'sly' };
export function lineAfter(mine: Hand, { outcome, guess }: PracticeReply): Line {
  if (outcome === 'draw') return { text: pick(['Same thought!', 'Great minds.', 'A draw. Again!']) };
  if (outcome === 'loss') {
    if (guess?.hand !== mine) return { text: pick(['Lucky me!', 'I’ll take it.']) };
    return { text: pick([`${hand(mine)}. I knew it!`, `I saw that ${hand(mine).toLowerCase()} coming.`, `${hand(mine)}, of course.`]), small: reason(guess.look) };
  }
  if (!guess) return { text: pick(['Well played.', 'That one is yours.']) };
  const expected = hand(guess.hand).toLowerCase();
  return { text: pick([`I was sure you would play ${expected}.`, `Not ${expected}? Hmm.`, 'I did not see that coming.']) };
}
export function lastLine(won: number, lost: number, foundHabits: boolean): Line & { mood: Mood } {
  if (won > lost) return { text: 'You beat me. How do you do that?', mood: 'sad' };
  if (won === lost) return { text: 'A draw. We think alike.', mood: 'sly' };
  return { text: foundHabits ? 'I can read you like a book.' : 'I had some luck there.', mood: 'glad' };
}
