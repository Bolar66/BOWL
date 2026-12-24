import type { RivalStory, Story } from '../../../shared/trivia';

// What the host remembers of the earlier games, in words. nameOf gives null for the player who reads this.
type NameOf = (userId: number) => string | null;

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const words = (n: number) => WORDS[n] ?? String(n);

export function openingText(story: Story, nameOf: NameOf): string {
  if (story.kind === 'new') {
    const name = nameOf(story.userId);
    return name === null ? 'And we have a new face tonight: you! Welcome to the show.' : `And we have a new face tonight: ${name}. Be nice!`;
  }
  const winner = nameOf(story.winnerId);
  const loser = nameOf(story.loserId) ?? 'you';
  switch (story.kind) {
    case 'streak': case 'revenge':
      return `${winner === null ? 'You have' : `${winner} has`} beaten ${loser} ${words(story.count)} times in a row. What about tonight?`;
    case 'close':
      return `Last time ${winner ?? 'you'} beat ${loser} by only ${story.points} ${story.points === 1 ? 'point' : 'points'}. Shall we see that again?`;
    case 'even':
      return `${winner ?? 'You'} and ${loser} have ${words(story.count)} wins each. Tonight we find out who is better!`;
  }
}

export function closingText(story: RivalStory, nameOf: NameOf): string {
  const winner = nameOf(story.winnerId);
  const loser = nameOf(story.loserId) ?? 'you';
  const start = winner === null ? 'You win!' : `And the winner is ${winner}!`;
  if (story.kind === 'revenge') return `${start} At last, after ${words(story.count)} defeats in a row against ${loser}!`;
  return story.kind === 'streak' ? `${start} That is ${words(story.count)} wins in a row against ${loser}!` : start;
}
