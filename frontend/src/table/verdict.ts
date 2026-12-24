import { other, type Team } from '../../../shared/shuffleboard';
import { pick } from '../studio/parts';
import type { Sign } from './hud';
import type { Feeling } from './watcher';

// What a throw did in words, and how everybody takes it

export interface Story {
  team: Team;
  mine: boolean;
  // The name of the other player
  rival: string;
  // The weight that was thrown: where it ended, how much it is worth, and whether it went over the far end
  state: 'in' | 'gutter' | 'short';
  worth: number;
  overEnd: boolean;
  // It stopped a hair too late
  missed: boolean;
  // Whose weight came to hang over the end
  hanger: Team | null;
  knocked: number;
  lost: number;
  // The side of the thrower came to the lead with it, and it was the last weight of the round
  leads: boolean;
  last: boolean;
}

export interface Verdict {
  sign?: Omit<Sign, 'id'>;
  feeling?: Feeling;
  cheer?: number;
  aww?: number;
  glad?: Team;
  hurt?: Team;
  words?: keyof typeof WORDS;
  chance?: number;
  hop?: boolean;
  confetti?: boolean;
  // How long it is looked at
  ms: number;
}

// What Otto says. The words that begin with "your" are about a throw of the player.
export const WORDS = {
  hit: ['Hey!', 'I liked that one', 'Rude'],
  hitTwo: ['Both of them?', 'Not both!'],
  hitYou: ['Excuse me', 'Coming through', 'Sorry. Not sorry'],
  hitYouTwo: ['Two for one'],
  yourHang: ['No way', 'How did it stop?'],
  hang: ['Did you see that?', 'Meant to do that'],
  yourGutter: ['So close', 'It was a nice try', 'Too much'],
  gutter: ['Oops', 'The table did it', 'We do not talk about that'],
  yourBest: ['Nice one', 'Hmm', 'Not bad'],
  best: ['Beat that', 'There we go'],
  yourSteal: ['That was my round!', 'Unbelievable'],
  steal: ['Thank you, thank you', 'Last one counts'],
  wait: ['Take your time', 'Any day now', 'I can wait'],
  win: ['Good game!'],
  lose: ['Again?'],
} as const;

export function verdictOf(s: Story): Verdict {
  const { team, mine, rival } = s;
  const plain = (text: string, small?: string): Verdict['sign'] => ({ text, small, look: 'plain' });
  const big = (text: string, small?: string, good = mine): Verdict['sign'] => ({ text, small, look: good ? 'mine' : 'theirs' });
  const sides = { glad: team, hurt: other(team) };

  if (s.hanger !== null) {
    const good = (s.hanger === team) === mine;
    return { sign: big('Hanger!', 'Worth 4 if it stays', good), feeling: 'wow', cheer: 0.5, glad: s.hanger, words: good ? 'yourHang' : 'hang', confetti: true, ms: 2300 };
  }
  if (s.knocked > 1) {
    return { sign: big(s.knocked > 2 ? 'Three gone!' : 'Double!', 'With one weight'), feeling: 'joy', cheer: 0.5, ...sides, words: mine ? 'hitTwo' : 'hitYouTwo', ms: 1700 };
  }
  if (s.last && s.leads) {
    const how = mine ? 'Your last weight takes the round' : `${rival} takes the round with the last weight`;
    return { sign: big('Stolen!', how), feeling: 'wow', cheer: mine ? 0.5 : 0.3, ...sides, words: mine ? 'yourSteal' : 'steal', ms: 1800 };
  }
  if (s.knocked) {
    return {
      sign: mine ? big(pick(['Knocked off!', 'Off it goes!', 'Clean hit!'])) : plain(pick([`${rival} knocks you off`, 'There goes yours'])),
      feeling: mine ? 'joy' : 'sly', cheer: mine ? 0.26 : 0.14, ...sides, words: mine ? 'hit' : 'hitYou', chance: 0.65, ms: 1350,
    };
  }
  if (s.state === 'gutter') {
    const text = s.lost ? 'Both in the gutter' : s.missed ? 'So close!' : s.overEnd ? pick(['Over the edge', 'Too much', 'Gone']) : 'Into the gutter';
    return { sign: plain(text, s.missed ? 'A hair too much' : undefined), feeling: 'sad', hurt: team, words: mine ? 'yourGutter' : 'gutter', chance: 0.6, ms: s.missed ? 1500 : 1100 };
  }
  if (s.state === 'short') return { sign: plain('Too short', 'It has to pass the first line'), feeling: 'sad', aww: 0.26, ms: 1100 };
  if (s.leads) {
    const sign = plain(mine ? 'You are ahead' : `${rival} is ahead`);
    if (s.worth < 3) return { sign, glad: team, hop: true, ms: 1100 };
    return { sign, glad: team, feeling: 'joy', cheer: mine ? 0.2 : 0.1, words: mine ? 'yourBest' : 'best', chance: 0.7, ms: 1100 };
  }
  return { ms: 700 };
}

// The best throws are seen again
export const isWorthReplay = (s: Story, hitSomething: boolean) => hitSomething
  && (s.knocked > 1 || s.hanger !== null || (s.knocked > 0 && ((s.last && s.leads) || (s.state === 'in' && s.worth >= 3))));
