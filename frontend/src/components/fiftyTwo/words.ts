import {
  GOAL, kindOfHand, KIND_NAMES, mayTell, mostSwaps, nameOf, playableIn, pointsOf, suitOf, type FiftyTwoView, type News, type OwnHand, type Round, type Score,
} from '../../../../shared/fiftyTwo';
import { cardName, SUIT_NAMES } from '../../cards/fiftyTwoHand';
import { many, playerIn, type Note } from '../cards/types';
import type { FiftyTwoRoom, FiftyTwoRoomInfo } from './types';

// What the game says in words

export type Task =
  // Choosing the cards to change, at most this many
  | { kind: 'swap'; most: number }
  // Telling the hand or keeping quiet about it
  | { kind: 'tell'; name: string }
  | { kind: 'play'; cards: string[] };

// What the player has to do now, if anything
export function taskOf({ phase, game, mine }: FiftyTwoRoom, myId: number): Task | null {
  if (!game || !mine) return null;
  if (phase === 'swap') return mine.swap ? null : { kind: 'swap', most: mostSwaps(game.seats.length, game.round) };
  if (game.turn !== myId) return null;
  if (phase === 'call') return mayTell(mine.hand, game.told) ? { kind: 'tell', name: KIND_NAMES[kindOfHand(mine.hand)]! } : null;
  if (phase === 'trick') return { kind: 'play', cards: playableIn(game.trick, mine.hand) };
  return null;
}

// The cards to change can be picked already while the others tell their hands. They belong to one round of one deal.
export function pickingFor({ phase, game, mine }: FiftyTwoRoom): { round: string; most: number; ahead: boolean } | null {
  if (!game || !mine || mine.hand.length === 0) return null;
  const ahead = (phase === 'call' || phase === 'score') && game.round < 3;
  if (!ahead && phase !== 'swap') return null;
  const round = (ahead ? game.round + 1 : game.round) as Round;
  return { round: `${game.deal}-${round}`, most: mostSwaps(game.seats.length, round), ahead };
}

// The five cards of the player, also after some of them have been played
export const wholeHand = (game: FiftyTwoView, mine: OwnHand, myId: number) => [...mine.hand, ...(game.played[myId] ?? [])];
// changes: can the hand still get better?
export function worth(hand: readonly string[], changes = false): { name: string; points: string } {
  const points = pointsOf(hand);
  return points > 0 ? { name: nameOf(hand), points: many(points, 'point') } : { name: changes ? 'No hand yet' : 'No hand', points: '0 points' };
}

export const suitToFollow = ({ trick }: FiftyTwoView) => (trick.length > 0 ? SUIT_NAMES[suitOf(trick[0]!.card)]! : null);

export interface Hint { text: string; urgent: boolean }
// The line under the own cards. picked: how many cards the player has already picked for the next change
export function hintFor(room: FiftyTwoRoom, myId: number, task: Task | null, picked = 0): Hint {
  const { phase, game, mine } = room;
  const quiet = (text: string): Hint => ({ text, urgent: false });
  if (!game) return quiet('');
  if (phase === 'deal') return quiet('Dealing the cards…');
  if (!mine) return quiet(phase === 'over' ? '' : 'You can join when this game ends');
  if (task?.kind === 'swap') return { text: `Tap the cards you want to change, ${task.most === 5 ? 'even all five' : `${task.most} at most`}`, urgent: true };
  if (phase === 'swap') return quiet('Waiting for the others to choose');
  if (task?.kind === 'tell') return { text: 'Tell your hand, or stay silent', urgent: true };
  if (task?.kind === 'play') {
    const suit = suitToFollow(game);
    const text = !suit ? 'Lead with any card' : suitOf(task.cards[0]!) === suitOf(game.trick[0]!.card) ? `Follow with ${suit}` : `You have no ${suit}. Play any card`;
    return { text: mine.hand.length === 1 ? 'The last trick is worth 5 points' : text, urgent: true };
  }
  if (pickingFor(room)?.ahead && game.turn !== myId) {
    const turn = game.turn === null ? '' : `${playerIn(room, game.turn).username}’s turn. `;
    return quiet(picked > 0 ? `${turn}${many(picked, 'card')} picked for the next change` : `${turn}You can already pick cards to change`);
  }
  if (phase === 'call' && game.turn === myId) return quiet(kindOfHand(mine.hand) === 0 ? 'You have no hand to tell' : 'A better hand has been told already');
  if (game.turn !== null) return quiet(`${playerIn(room, game.turn).username}’s turn`);
  return quiet(phase === 'call' ? 'The best hand gets the points' : '');
}

// What happens beside the name of a player. What they told about their hand stays there until the round ends.
export function noteOf(item: News, myId: number): Note | null {
  if (item.kind === 'swap' && item.broke) return { n: item.n, who: item.by, text: item.by === myId ? 'You break your hand up' : 'I’m breaking it up', loud: true };
  if (item.kind === 'take' && !item.last) return { n: item.n, who: item.by, text: item.by === myId ? 'Your trick, you lead' : 'My trick', loud: false };
  return null;
}
export const saidBy = ({ phase, game }: FiftyTwoRoomInfo, id: number) => (game && (phase === 'call' || phase === 'score') && game.round < 3 ? game.said[id] ?? null : null);

// The line under the name of a player
export function stateOf({ phase, game }: FiftyTwoRoomInfo, id: number): string {
  if (!game) return '';
  const cards = game.backs[id]?.length ?? 0;
  if (phase === 'swap') return game.ready.includes(id) ? 'Ready' : 'Choosing';
  if ((phase === 'call' || (phase === 'trick' && cards === 5)) && id in game.swapped) return `${game.swapped[id]} new`;
  if (game.open?.[id]) return worth(game.open[id]).name;
  return many(cards, 'card');
}

const listOf = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] ?? '');
const namesOf = (room: FiftyTwoRoomInfo, ids: readonly number[], myId: number) => listOf([...ids].sort((a, b) => Number(b === myId) - Number(a === myId)).map(id => (id === myId ? 'You' : playerIn(room, id).username)));

// The points of a round, on top of the table
export function resultOf(room: FiftyTwoRoomInfo, myId: number): { title: string; text: string; deal: string | null } | null {
  const { phase, game } = room;
  const score = game?.results[game.results.length - 1];
  if (!game || !score || (phase !== 'score' && phase !== 'best')) return null;
  const { what, winners, points, name, kind } = score;
  const who = namesOf(room, winners, myId);
  const one = winners.length === 1 && winners[0] !== myId;
  const worthOf = `${name ?? (kind === null ? '' : KIND_NAMES[kind])}, ${many(points, 'point')}${winners.length > 1 ? ' each' : ''}`;
  const deal = what === 'best' ? dealOf(room, game.results, myId) : null;
  if (what === 'straight flush') return { title: 'Straight flush!', text: `${who} ${one ? 'wins' : 'win'} the whole game at once`, deal: null };
  if (winners.length === 0) return { title: what === 'best' ? 'Nobody has a hand' : 'Nobody told a hand', text: 'No points this time', deal };
  if (what === 'trick') return { title: `${who} ${one ? 'takes' : 'take'} the last trick`, text: many(points, 'point'), deal: null };
  if (what === 'best') return { title: `${who} ${one ? 'has' : 'have'} the best hand`, text: worthOf, deal };
  return { title: `${who} ${one ? 'wins' : 'win'} the round`, text: worthOf, deal: null };
}
// What everybody got from the whole deal
function dealOf(room: FiftyTwoRoomInfo, results: readonly Score[], myId: number) {
  const got = new Map<number, number>();
  for (const { winners, points } of results) for (const id of winners) got.set(id, (got.get(id) ?? 0) + points);
  const list = [...got].sort((a, b) => b[1] - a[1]).map(([id, points]) => `${namesOf(room, [id], myId)} ${points}`);
  return list.length > 0 ? `This deal: ${list.join(', ')}` : null;
}

// The same for a screen reader, which hears what is seen on the table
export function tellNews(item: News, room: FiftyTwoRoomInfo, myId: number): string {
  const name = (id: number) => (id === myId ? 'You' : playerIn(room, id).username);
  const does = (id: number, verb: string) => `${name(id)} ${id === myId ? verb : `${verb}s`}`;
  switch (item.kind) {
    case 'swap': return `${does(item.by, 'change')} ${many(item.count, 'card')}${item.broke ? ', and the winning hand is broken up' : ''}.`;
    case 'say': return `${does(item.by, 'say')} ${item.text.toLowerCase()}.`;
    case 'play': return `${does(item.by, 'play')} the ${cardName(item.card).toLowerCase()}.`;
    case 'take': return `${does(item.by, 'take')} the trick.`;
    case 'score': {
      const { winners, points } = item.score;
      return winners.length > 0 ? `${namesOf(room, winners, myId)}: ${many(points, 'point')}.` : 'Nobody gets points.';
    }
  }
}

export const headingOf = ({ game }: FiftyTwoRoomInfo, myId: number) => ({
  title: `Deal ${game?.deal ?? 1}, ${game?.round === 3 ? 'tricks' : `round ${game?.round ?? 1}`}`,
  text: game && myId in game.scores ? `${game.scores[myId]} of ${GOAL} points` : null,
});
