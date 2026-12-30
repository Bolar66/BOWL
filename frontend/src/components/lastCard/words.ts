import { faceOf, goesWith, isWild, throwable, type LastCardView, type News } from '../../../../shared/lastCard';
import { GLAZE } from '../../cards/glaze';
import { many, playerIn, type Note } from '../cards/types';
import type { LastCardRoom, LastCardRoomInfo } from './types';

// What the game says in words

// The own cards that may be thrown now. Null when it is not the player's turn.
export function mayThrow(room: LastCardRoom, myId: number): number[] | null {
  const { phase, game, mine, settings } = room;
  if (phase !== 'play' || !game || !mine || game.turn !== myId || !game.colour) return null;
  return throwable(mine.hand, { top: game.bowl[game.bowl.length - 1]!, colour: game.colour, stack: game.stack, stacking: settings.stacking, drawn: mine.drawn });
}

// With the house rule of throwing several at once, the cards are picked first when there is something to choose. These may be
// thrown with the picked ones, and those are here too.
export function mayAdd(room: LastCardRoom, picked: readonly number[]): number[] {
  const [first] = picked;
  return first === undefined || !room.mine ? [] : [first, ...goesWith(first, room.mine.hand)];
}
export const hasPairs = ({ settings, mine }: LastCardRoom, card: number) => !!settings.together && !!mine && goesWith(card, mine.hand).length > 0;

const signs = (card: number) => ({ skip: 'skips', reverse: 'reverses', wild: 'wild cards' } as Record<string, string>)[faceOf(card).sign] ?? `${faceOf(card).sign}s`;

// What the last card asks for: "green or a 7"
export function wanted({ bowl, colour }: LastCardView): string {
  const top = bowl[bowl.length - 1]!;
  const { sign } = faceOf(top);
  const name = GLAZE[colour!].name.toLowerCase();
  if (isWild(top)) return name;
  return `${name} or ${sign === '8' ? 'an' : 'a'} ${sign}`;
}

export interface Hint { text: string; urgent: boolean }
// The line under the own cards
export function hintFor(room: LastCardRoom, may: readonly number[] | null, picked: readonly number[] = []): Hint {
  const { phase, game, mine, settings } = room;
  if (!game) return { text: '', urgent: false };
  if (phase === 'deal') return { text: 'Dealing the cards…', urgent: false };
  if (phase !== 'play' || game.turn === null) return { text: '', urgent: false };
  if (!may) return { text: mine ? `${playerIn(room, game.turn).username}’s turn` : 'You can join when this game ends', urgent: false };
  const top = picked[picked.length - 1];
  if (top !== undefined) {
    const { colour } = faceOf(top);
    if (picked.length === 1 && hasPairs(room, top)) return { text: `Add more ${signs(top)}, or throw`, urgent: true };
    return { text: colour ? `${GLAZE[colour].name} goes on top` : 'Throw, and choose the colour', urgent: true };
  }
  if (game.stack > 0) {
    const ways = [may.length > 0 && 'answer with the same', game.doubted !== null && 'doubt it', `take ${game.stack}`].filter(Boolean) as string[];
    const text = ways.length > 1 ? `${ways.slice(0, -1).join(', ')} or ${ways[ways.length - 1]}` : ways[0]!;
    return { text: text[0]!.toUpperCase() + text.slice(1), urgent: true };
  }
  if (mine!.drawn !== null) return { text: 'It fits! Throw it, or pass', urgent: true };
  return { text: may.length > 0 ? 'Throw a card that fits' : settings.untilFits ? 'Nothing fits. Draw until a card does' : 'Nothing fits. Draw a card', urgent: true };
}

// What a player seems to say, or what happens to them, beside their name
export function noteOf(item: News, myId: number): Note | null {
  const note = (who: number, text: string, loud = false): Note => ({ n: item.n, who, text, loud });
  switch (item.kind) {
    case 'throw': return isWild(item.card) ? note(item.by, `${GLAZE[item.colour].name}!`) : null;
    case 'draw': {
      const cards = item.count === 1 ? 'a card' : item.count;
      const take = item.by === myId ? `You take ${cards}` : `Takes ${cards}`;
      if (item.why === 'turn') return item.count > 1 ? note(item.by, take) : null;
      if (item.why === 'bluff') return note(item.by, `It was a bluff! ${take}`, true);
      if (item.why === 'wrong') return note(item.by, `It was allowed. ${take}`, true);
      return note(item.by, take, true);
    }
    case 'skip': return note(item.who, item.who === myId ? 'You are skipped' : 'Skipped');
    case 'doubt': return note(item.by, 'I doubt that!', true);
    case 'caught': return note(item.by, item.who === myId ? 'You forgot “Last card!”' : 'Forgot “Last card!”', true);
    case 'said': return note(item.by, 'Last card!', true);
    default: return null;
  }
}

// The stamp on a player who loses a turn, and how many cards they have to take
export function stampOf(item: News): { n: number; who: number; cards: number } | null {
  if (item.kind === 'skip') return { n: item.n, who: item.who, cards: 0 };
  return item.kind === 'draw' && item.why !== 'turn' ? { n: item.n, who: item.by, cards: item.count } : null;
}

// The same for a screen reader, which hears what is seen on the table
export function tellNews(item: News, room: LastCardRoomInfo, myId: number): string {
  const name = (id: number) => (id === myId ? 'You' : playerIn(room, id).username);
  const does = (id: number, verb: string) => `${name(id)} ${id === myId ? verb : `${verb}s`}`;
  switch (item.kind) {
    case 'open': return `The first card is ${cardInWords(item.card)}.`;
    case 'throw': return `${does(item.by, 'throw')} ${cardInWords(item.card)}${isWild(item.card) ? `, and the colour is ${GLAZE[item.colour].name.toLowerCase()}` : ''}.`;
    case 'draw': return `${does(item.by, 'take')} ${item.count} ${item.count === 1 ? 'card' : 'cards'}.`;
    case 'skip': return `${name(item.who)} ${item.who === myId ? 'are' : 'is'} skipped.`;
    case 'reverse': return 'The direction turns.';
    case 'doubt': return `${does(item.by, 'doubt')} it.`;
    case 'said': return `${does(item.by, 'call')} last card.`;
    case 'caught': return `${name(item.who)} forgot to call the last card.`;
  }
}
export function cardInWords(card: number) {
  const { colour, sign } = faceOf(card);
  return colour ? `${GLAZE[colour].name.toLowerCase()} ${sign}` : sign === '+4' ? 'a wild +4' : 'a wild card';
}

export function roundEnd(room: LastCardRoomInfo, myId: number): { title: string; text: string } | null {
  const result = room.game?.result;
  if (!result) return null;
  const mine = result.winner === myId;
  const name = playerIn(room, result.winner).username;
  return {
    title: mine ? 'You win the round!' : `${name} wins the round`,
    text: room.settings.target > 0 ? `${many(result.points, 'point')} from the cards left in the others’ hands` : 'The first empty hand',
  };
}
