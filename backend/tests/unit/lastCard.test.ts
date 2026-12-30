import { describe, expect, it } from 'vitest';
import { COLOURS, DECK, faceOf, fits, isWild, pointsIn, pointsOf, type Colour, type Sign } from '../../../shared/lastCard';
import { bestColour, chooseMove } from '../../src/games/lastCard/bots';
import {
  callLastCard, catchForgetter, deal, doubtCard, drawCard, inTurn, keepCard, openRound, playable, throwCard,
  type Table,
} from '../../src/games/lastCard/table';
import type { Random } from '../../src/games/shuffle';

// The same cards every time
function seeded(seed = 7): Random {
  let s = seed;
  return limit => { s = (s * 48271) % 2147483647; return s % limit; };
}
const OFF = { stacking: false, together: false, untilFits: false };
const never: Random = limit => limit - 1;

// The number of a card, for example 'tomato 5'. The second one of the same look is asked for with nth.
function card(name: string, nth = 0): number {
  const [colour, sign] = name.includes(' ') ? name.split(' ') as [Colour, Sign] : [null, name as Sign];
  const found = DECK.flatMap((face, i) => (face.colour === colour && face.sign === sign ? [i] : []))[nth];
  if (found === undefined) throw new Error(`no card ${name}`);
  return found;
}
const cards = (...names: string[]) => names.map((name, i) => card(name, names.slice(0, i).filter(n => n === name).length));

// A table where these players have these cards, and the pile has the rest
function tableWith(hands: string[][], top: string, more: Partial<Table> = {}): Table {
  const used = new Set<number>();
  const take = (name: string) => {
    for (let nth = 0; ; nth++) { const c = card(name, nth); if (!used.has(c)) { used.add(c); return c; } }
  };
  const bowl = [take(top)];
  const held = Object.fromEntries(hands.map((names, i) => [i + 1, names.map(take)]));
  return {
    seats: hands.map((_, i) => i + 1), first: 0, turn: 0, direction: 1, hands: held, bowl, pile: DECK.map((_, c) => c).filter(c => !used.has(c)),
    colour: faceOf(bowl[0]!).colour ?? 'tomato', stack: 0, doubt: null, drawn: null, said: [], forgot: null, stacking: false, news: [], result: null, ...more,
  };
}
const news = (table: Table) => table.news.map(({ n: _, ...rest }) => rest);
const total = (table: Table) => [...table.pile, ...table.bowl, ...Object.values(table.hands).flat()];
const play = (table: Table, userId: number, name: string, colour: Colour | null = null) => throwCard(table, userId, table.hands[userId]!.find(c => {
  const face = faceOf(c);
  return name === (face.colour ? `${face.colour} ${face.sign}` : face.sign);
})!, colour, never);

describe('the deck of Last Card', () => {
  it('has 108 cards: one 0 and two of the others in each colour, and four of both wild cards', () => {
    expect(DECK).toHaveLength(108);
    for (const colour of COLOURS) {
      expect(DECK.filter(f => f.colour === colour)).toHaveLength(25);
      expect(DECK.filter(f => f.colour === colour && f.sign === '0')).toHaveLength(1);
      expect(DECK.filter(f => f.colour === colour && f.sign === '+2')).toHaveLength(2);
    }
    expect(DECK.filter(f => f.sign === 'wild')).toHaveLength(4);
    expect(DECK.filter(f => f.sign === '+4')).toHaveLength(4);
  });

  it('a card fits with the colour, the number or the sign, and a wild card always', () => {
    const top = card('tomato 5');
    expect(['tomato 9', 'jade 5', 'tomato skip', 'wild', '+4'].map(n => fits(card(n), top, 'tomato'))).toEqual([true, true, true, true, true]);
    expect(['jade 9', 'honey skip'].map(n => fits(card(n), top, 'tomato'))).toEqual([false, false]);
    // After a wild card only the chosen colour counts
    expect(fits(card('jade 5'), card('wild'), 'jade')).toBe(true);
    expect(fits(card('tomato 5'), card('wild'), 'jade')).toBe(false);
  });

  it('on stacked cards only the same sign goes', () => {
    expect(fits(card('jade +2'), card('tomato +2'), 'tomato', 2)).toBe(true);
    expect(fits(card('tomato 5'), card('tomato +2'), 'tomato', 2)).toBe(false);
    expect(fits(card('+4'), card('tomato +2'), 'tomato', 2)).toBe(false);
    expect(fits(card('+4', 1), card('+4'), 'jade', 4)).toBe(true);
  });

  it('the numbers are worth themselves, the action cards 20 and the wild ones 50', () => {
    expect(['tomato 0', 'jade 7', 'honey skip', 'honey reverse', 'violet +2', 'wild', '+4'].map(n => pointsOf(card(n)))).toEqual([0, 7, 20, 20, 20, 50, 50]);
    expect(pointsIn(cards('jade 7', 'jade 7', 'wild'))).toBe(64);
  });
});

describe('the start of a round', () => {
  it('deals seven cards to everybody and never begins with a wild card', () => {
    for (let seed = 1; seed < 200; seed++) {
      const table = deal([1, 2, 3, 4, 5, 6], 2, OFF, seeded(seed));
      expect(Object.values(table.hands).map(h => h.length)).toEqual([7, 7, 7, 7, 7, 7]);
      expect(new Set(total(table)).size).toBe(108);
      expect(isWild(table.bowl[0]!)).toBe(false);
      expect(table.colour).toBe(faceOf(table.bowl[0]!).colour);
      expect(inTurn(table)).toBe(3);
    }
  });

  it('the first card does what it says', () => {
    const start = (top: string, more: Partial<Table> = {}) => { const t = tableWith([['jade 1'], ['jade 2'], ['jade 3', 'honey +2']], top, more); openRound(t, never); return t; };
    expect(inTurn(start('tomato 4'))).toBe(1);
    expect(inTurn(start('tomato skip'))).toBe(2);
    const turned = start('tomato reverse');
    expect([inTurn(turned), turned.direction]).toEqual([3, -1]);
    const taken = start('tomato +2');
    expect([inTurn(taken), taken.hands[1]!.length]).toEqual([2, 3]);
    // With stacking the first player may answer
    const answered = start('tomato +2', { turn: 2, stacking: true });
    expect([inTurn(answered), answered.stack]).toEqual([3, 2]);
  });

  it('the numbers of the news go on from the last round', () => {
    const table = deal([1, 2], 0, OFF, never, [{ kind: 'reverse', n: 41 }]);
    expect(table.news.map(x => x.n)).toEqual([41, 42]);
  });
});

describe('a turn', () => {
  it('only the player in turn may throw, and only a card that fits and is their own', () => {
    const table = tableWith([['tomato 1', 'jade 9'], ['tomato 2', 'tomato 3']], 'tomato 5');
    expect(play(table, 2, 'tomato 2')).toBe(false);
    expect(play(table, 1, 'jade 9')).toBe(false);
    expect(throwCard(table, 1, table.hands[2]![0]!, null, never)).toBe(false);
    expect(total(table)).toHaveLength(108);
    expect(play(table, 1, 'tomato 1')).toBe(true);
    expect([inTurn(table), faceOf(table.bowl[1]!).sign]).toEqual([2, '1']);
  });

  it('a wild card needs a colour, and the next one follows it', () => {
    const table = tableWith([['wild', 'jade 9', 'jade 1'], ['tomato 2', 'violet 3', 'jade 4']], 'tomato 5');
    expect(play(table, 1, 'wild')).toBe(false);
    expect(play(table, 1, 'wild', 'violet')).toBe(true);
    expect(playable(table, 2).map(c => faceOf(c).colour)).toEqual(['violet']);
  });

  it('a drawn card may be thrown at once or kept, but no other card', () => {
    const table = tableWith([['tomato 1', 'jade 9'], ['tomato 2', 'jade 3']], 'tomato 5');
    table.pile.push(table.pile.splice(table.pile.indexOf(card('tomato 7')), 1)[0]!);
    expect(drawCard(table, 1, never)).toBe(true);
    expect([inTurn(table), table.drawn]).toEqual([1, card('tomato 7')]);
    expect(drawCard(table, 1, never)).toBe(false);
    expect(play(table, 1, 'tomato 1')).toBe(false);
    expect(keepCard(table, 1)).toBe(true);
    expect([inTurn(table), table.hands[1]!.length, table.drawn]).toEqual([2, 3, null]);
  });

  it('a drawn card that does not fit ends the turn', () => {
    const table = tableWith([['jade 9'], ['tomato 2', 'jade 3']], 'tomato 5');
    table.pile.push(table.pile.splice(table.pile.indexOf(card('jade 7')), 1)[0]!);
    expect(drawCard(table, 1, never)).toBe(true);
    expect([inTurn(table), table.hands[1]!.length]).toEqual([2, 2]);
    expect(keepCard(table, 1)).toBe(false);
  });

  it('skip, reverse and +2 do what they say', () => {
    const three = (name: string) => { const t = tableWith([[name, 'jade 1', 'jade 2'], ['jade 3', 'jade 4'], ['jade 5', 'jade 6']], 'tomato 5'); play(t, 1, name); return t; };
    expect(inTurn(three('tomato skip'))).toBe(3);
    expect(inTurn(three('tomato reverse'))).toBe(3);
    const two = three('tomato +2');
    expect([inTurn(two), two.hands[2]!.length, two.stack]).toEqual([3, 4, 0]);
    expect(news(two).slice(1)).toEqual([{ kind: 'draw', by: 2, count: 2, why: '+2' }]);
  });

  it('with two players reverse gives the turn back, like skip', () => {
    for (const name of ['tomato skip', 'tomato reverse']) {
      const table = tableWith([[name, 'jade 1', 'jade 2'], ['jade 3', 'jade 4']], 'tomato 5');
      play(table, 1, name);
      expect(inTurn(table)).toBe(1);
      expect(news(table).slice(-1)[0]).toEqual({ kind: 'skip', who: 2 });
    }
  });

  it('when the pile runs out, the bowl is shuffled into a new one without its top card', () => {
    const table = tableWith([['jade 9'], ['tomato 2', 'jade 3']], 'tomato 5');
    table.bowl = [...table.pile.splice(0), ...table.bowl];
    drawCard(table, 1, seeded());
    expect([table.bowl.length, table.pile.length, new Set(total(table)).size]).toEqual([1, 103, 108]);
  });
});

describe('a +4', () => {
  const bluff = () => tableWith([['+4', 'tomato 1', 'jade 2'], ['jade 3', 'jade 4'], ['jade 5', 'jade 6']], 'tomato 5');
  const honest = () => tableWith([['+4', 'violet 1', 'jade 2'], ['jade 3', 'jade 4'], ['jade 5', 'jade 6']], 'tomato 5');

  it('the next player may take the four, and loses the turn', () => {
    const table = honest();
    play(table, 1, '+4', 'violet');
    expect([inTurn(table), table.stack, playable(table, 2)]).toEqual([2, 4, []]);
    drawCard(table, 2, never);
    expect([inTurn(table), table.hands[2]!.length, table.stack, table.doubt]).toEqual([3, 6, 0, null]);
  });

  it('a doubted bluff: the bluffer takes the four and the doubter plays', () => {
    const table = bluff();
    play(table, 1, '+4', 'jade');
    expect(doubtCard(table, 3, never)).toBe(false);
    expect(doubtCard(table, 2, never)).toBe(true);
    expect([inTurn(table), table.hands[1]!.length, table.hands[2]!.length, table.stack]).toEqual([2, 6, 2, 0]);
    expect(playable(table, 2)).toHaveLength(2);
    expect(news(table).slice(-2)).toEqual([{ kind: 'doubt', by: 2, of: 1, right: true }, { kind: 'draw', by: 1, count: 4, why: 'bluff' }]);
  });

  it('a wrong doubt costs six cards and the turn', () => {
    const table = honest();
    play(table, 1, '+4', 'jade');
    doubtCard(table, 2, never);
    expect([inTurn(table), table.hands[1]!.length, table.hands[2]!.length]).toEqual([3, 2, 8]);
    expect(doubtCard(table, 3, never)).toBe(false);
  });

  it('the same number in another colour does not make it a bluff', () => {
    const table = tableWith([['+4', 'jade 5'], ['jade 3', 'jade 4']], 'tomato 5');
    play(table, 1, '+4', 'jade');
    expect(table.doubt).toEqual({ of: 1, honest: true });
  });
});

describe('stacking', () => {
  it('a +2 is answered with a +2, and the one who cannot takes them all', () => {
    const table = tableWith([['tomato +2', 'jade 1', 'jade 2'], ['jade +2', 'jade 3', 'jade 4'], ['jade 5', 'jade 6']], 'tomato 5', { stacking: true });
    play(table, 1, 'tomato +2');
    expect([inTurn(table), table.stack]).toEqual([2, 2]);
    expect(playable(table, 2).map(c => faceOf(c).sign)).toEqual(['+2']);
    play(table, 2, 'jade +2');
    // The third player has nothing to answer with, so the cards come at once
    expect([inTurn(table), table.hands[3]!.length, table.stack]).toEqual([1, 6, 0]);
  });

  it('the player may also take the cards though they could answer', () => {
    const table = tableWith([['tomato +2', 'jade 1', 'jade 2'], ['jade +2', 'jade 3']], 'tomato 5', { stacking: true });
    play(table, 1, 'tomato +2');
    drawCard(table, 2, never);
    expect([inTurn(table), table.hands[2]!.length]).toEqual([1, 4]);
  });

  it('an answered +4 cannot be doubted any more', () => {
    const table = tableWith([['+4', 'jade 1', 'jade 2'], ['+4', 'jade 3', 'jade 4'], ['+4', 'jade 5', 'jade 6']], 'tomato 5', { stacking: true });
    play(table, 1, '+4', 'jade');
    expect(table.doubt?.of).toBe(1);
    play(table, 2, '+4', 'honey');
    expect([inTurn(table), table.stack, table.doubt]).toEqual([3, 8, null]);
    expect(doubtCard(table, 3, never)).toBe(false);
  });
});

describe('several cards at once', () => {
  // Throws these cards of the first player, the first one first
  const throwAll = (table: Table, names: string[], colour: Colour | null = null) => {
    const hand = [...table.hands[1]!];
    const [first, ...more] = names.map(name => hand.splice(hand.findIndex(c => name === (faceOf(c).colour ? `${faceOf(c).colour} ${faceOf(c).sign}` : faceOf(c).sign)), 1)[0]!);
    return throwCard(table, 1, first!, colour, never, more);
  };
  const three = (mine: string[], more: Partial<Table> = {}) => tableWith([mine, ['jade 3', 'jade 4'], ['jade 6', 'jade 8']], 'tomato 5', { together: true, ...more });

  it('the first one must fit and the others have the same number. The last one is on top and tells the colour.', () => {
    const table = three(['tomato 7', 'jade 7', 'violet 7', 'jade 1', 'jade 2']);
    expect(throwAll(table, ['tomato 7', 'violet 7', 'jade 7'])).toBe(true);
    expect([inTurn(table), table.colour, table.hands[1]!.length, table.bowl.length]).toEqual([2, 'jade', 2, 4]);
    expect(news(table).map(n => n.kind === 'throw' && n.colour)).toEqual(['tomato', 'violet', 'jade']);
    expect(new Set(total(table)).size).toBe(108);
  });

  it('nothing else is allowed, and then nothing changes', () => {
    const table = three(['tomato 7', 'jade 7', 'jade 1', 'tomato 1']);
    const [seven, other, one] = table.hands[1]! as [number, number, number];
    const before = structuredClone(table);
    const tries: [number, number[]][] = [[other, [seven]], [seven, [one]], [seven, [seven]], [seven, [other, other]], [seven, [card('violet 7')]]];
    for (const [first, more] of tries) expect(throwCard(table, 1, first, null, never, more)).toBe(false);
    expect(table).toEqual(before);
    // Without the rule of the house only one goes at a time
    table.together = false;
    expect(throwCard(table, 1, seven, null, never, [other])).toBe(false);
    expect(throwCard(table, 1, seven, null, never)).toBe(true);
  });

  it('every card does what it says: +2, skip and reverse', () => {
    const plus = three(['tomato +2', 'jade +2', 'jade 1', 'jade 2']);
    throwAll(plus, ['tomato +2', 'jade +2']);
    expect([inTurn(plus), plus.hands[2]!.length]).toEqual([3, 6]);
    const skips = three(['tomato skip', 'jade skip', 'jade 1', 'jade 2']);
    throwAll(skips, ['tomato skip', 'jade skip']);
    expect(inTurn(skips)).toBe(1);
    expect(news(skips).slice(-2)).toEqual([{ kind: 'skip', who: 2 }, { kind: 'skip', who: 3 }]);
    // Nobody is skipped twice
    const many = three(['tomato skip', 'jade skip', 'violet skip', 'jade 1', 'jade 2']);
    throwAll(many, ['tomato skip', 'violet skip', 'jade skip']);
    expect([inTurn(many), news(many).filter(n => n.kind === 'skip').length]).toEqual([1, 2]);
    // Turned twice, the direction is the same
    const turned = three(['tomato reverse', 'jade reverse', 'jade 1', 'jade 2']);
    throwAll(turned, ['tomato reverse', 'jade reverse']);
    expect([inTurn(turned), turned.direction, news(turned).length]).toEqual([2, 1, 2]);
  });

  it('two +4 give eight cards. A doubt is about them all.', () => {
    const honest = three(['+4', '+4', 'violet 1', 'jade 2']);
    throwAll(honest, ['+4', '+4'], 'jade');
    expect([inTurn(honest), honest.stack]).toEqual([2, 8]);
    doubtCard(honest, 2, never);
    expect([inTurn(honest), honest.hands[2]!.length]).toEqual([3, 12]);
    const bluff = three(['+4', '+4', 'tomato 1', 'jade 2']);
    throwAll(bluff, ['+4', '+4'], 'jade');
    doubtCard(bluff, 2, never);
    expect([inTurn(bluff), bluff.hands[1]!.length, bluff.hands[2]!.length]).toEqual([2, 10, 2]);
  });

  it('stacked cards may be answered with several', () => {
    const table = three(['jade +2', 'violet +2', 'jade 1', 'jade 2'], { stacking: true, stack: 2 });
    table.bowl.push(table.pile.splice(table.pile.indexOf(card('tomato +2')), 1)[0]!);
    throwAll(table, ['jade +2', 'violet +2']);
    expect([inTurn(table), table.hands[2]!.length]).toEqual([3, 8]);
  });

  it('a drawn card takes the ones with the same number along', () => {
    const table = three(['jade 7', 'jade 1', 'jade 2'], { drawn: null });
    table.pile.push(table.pile.splice(table.pile.indexOf(card('tomato 7')), 1)[0]!);
    drawCard(table, 1, never);
    expect(throwAll(table, ['tomato 7', 'jade 7'])).toBe(true);
    expect(table.hands[1]).toHaveLength(2);
  });

  it('the last card is called before throwing the others, and all of them may be thrown to win', () => {
    const table = three(['tomato 7', 'jade 7', 'jade 1']);
    expect(callLastCard(table, 1)).toBe(true);
    throwAll(table, ['tomato 7', 'jade 7']);
    expect([table.said, table.forgot]).toEqual([[1], null]);
    // Only one of them was thrown, so the call does not count
    const kept = three(['tomato 7', 'jade 7', 'jade 1']);
    callLastCard(kept, 1);
    throwAll(kept, ['tomato 7']);
    expect([kept.said, kept.forgot]).toEqual([[], null]);
    expect(callLastCard(three(['tomato 7', 'jade 6', 'jade 1']), 1)).toBe(false);
    const out = three(['tomato 7', 'jade 7']);
    throwAll(out, ['tomato 7', 'jade 7']);
    expect(out.result).toMatchObject({ winner: 1 });
  });

  it('a bot throws them all, with its best colour on top, but saves the wild cards', () => {
    const move = chooseMove(three(['tomato 7', 'jade 7', 'violet 7', 'jade 1', 'jade 2']), never);
    expect(move).toMatchObject({ do: 'throw', card: card('tomato 7') });
    expect(move.do === 'throw' && move.more.map(c => faceOf(c).colour)).toEqual(['violet', 'jade']);
    expect(chooseMove(three(['wild', 'wild', 'jade 1', 'jade 2']), never)).toMatchObject({ card: card('wild'), more: [] });
    expect(chooseMove(three(['wild', 'wild']), never)).toMatchObject({ more: [expect.any(Number)] });
  });
});

describe('drawing until a card fits', () => {
  // The pile gives these cards, the first one first
  const withPile = (names: string[], more: Partial<Table> = {}) => {
    const table = tableWith([['jade 9'], ['tomato 2', 'jade 3']], 'tomato 5', { untilFits: true, ...more });
    const next = names.map(name => card(name));
    table.pile = [...table.pile.filter(c => !next.includes(c)), ...next.reverse()];
    return table;
  };

  it('stops at the first card that fits, and it may be thrown or kept', () => {
    const table = withPile(['jade 1', 'violet 2', 'honey 3', 'tomato 8', 'tomato 9']);
    drawCard(table, 1, never);
    expect([inTurn(table), table.hands[1]!.length, table.drawn]).toEqual([1, 5, card('tomato 8')]);
    expect(news(table)).toEqual([{ kind: 'draw', by: 1, count: 4, why: 'turn' }]);
    expect(keepCard(table, 1)).toBe(true);
    expect(inTurn(table)).toBe(2);
  });

  it('the cards of a +2 are still only two', () => {
    const table = withPile(['jade 1', 'violet 2', 'honey 3'], { stack: 2 });
    drawCard(table, 1, never);
    expect([inTurn(table), table.hands[1]!.length]).toEqual([2, 3]);
  });

  it('when no card fits and none are left, the turn passes', () => {
    const table = withPile([]);
    const fitting = table.pile.filter(c => fits(c, table.bowl[0]!, 'tomato'));
    table.pile = table.pile.filter(c => !fitting.includes(c));
    table.hands[2]!.push(...fitting);
    drawCard(table, 1, seeded());
    expect([inTurn(table), table.pile.length, table.drawn]).toEqual([2, 0, null]);
    expect(new Set(total(table)).size).toBe(108);
  });
});

describe('the last card', () => {
  const almost = () => tableWith([['tomato 1', 'jade 2'], ['tomato 3', 'jade 4', 'jade 6'], ['tomato 7', 'jade 5']], 'tomato 5');

  it('called in advance: nobody can catch the player', () => {
    const table = almost();
    expect(callLastCard(table, 1)).toBe(true);
    expect(callLastCard(table, 1)).toBe(false);
    play(table, 1, 'tomato 1');
    expect([table.said, table.forgot]).toEqual([[1], null]);
    expect(news(table).slice(-1)[0]).toEqual({ kind: 'said', by: 1 });
    expect(catchForgetter(table, 2, never)).toBe(false);
  });

  it('forgotten and noticed: two cards', () => {
    const table = almost();
    play(table, 1, 'tomato 1');
    expect(table.forgot).toBe(1);
    expect(catchForgetter(table, 1, never)).toBe(false);
    expect(catchForgetter(table, 3, never)).toBe(true);
    expect([table.hands[1]!.length, table.forgot]).toEqual([3, null]);
    expect(catchForgetter(table, 2, never)).toBe(false);
  });

  it('called late but before anybody noticed', () => {
    const table = almost();
    play(table, 1, 'tomato 1');
    expect(callLastCard(table, 1)).toBe(true);
    expect(catchForgetter(table, 2, never)).toBe(false);
  });

  it('it is too late to notice when the next player has done something', () => {
    const table = almost();
    play(table, 1, 'tomato 1');
    play(table, 2, 'tomato 3');
    expect(catchForgetter(table, 3, never)).toBe(false);
    expect(table.hands[1]).toHaveLength(1);
  });

  it('it cannot be called with more cards, on another player’s turn, or when nothing can be thrown', () => {
    expect(callLastCard(almost(), 2)).toBe(false);
    expect(callLastCard(almost(), 3)).toBe(false);
    expect(callLastCard(tableWith([['jade 1', 'jade 2'], ['jade 3']], 'tomato 5'), 1)).toBe(false);
  });

  it('a call does not count if the card was not thrown after all', () => {
    const table = almost();
    callLastCard(table, 1);
    drawCard(table, 1, never);
    if (table.drawn !== null) keepCard(table, 1);
    expect(table.said).toEqual([]);
  });

  it('an empty hand wins the round and the points of the others', () => {
    const table = tableWith([['tomato 1'], ['tomato 3', 'wild'], ['jade skip']], 'tomato 5');
    play(table, 1, 'tomato 1');
    expect(table.result).toMatchObject({ winner: 1, points: 3 + 50 + 20 });
    expect([playable(table, 2), drawCard(table, 2, never)]).toEqual([[], false]);
  });

  it('going out with a +2 or a +4 still gives the cards to the next one, and they count', () => {
    for (const [name, count] of [['tomato +2', 2], ['+4', 4]] as const) {
      const table = tableWith([[name], ['tomato 3']], 'tomato 5');
      play(table, 1, name, 'jade');
      expect(table.hands[2]).toHaveLength(1 + count);
      expect(table.result!.points).toBe(pointsIn(table.hands[2]!));
    }
  });
});

describe('the bots', () => {
  it('choose the colour that they have most of', () => {
    expect(bestColour(cards('jade 1', 'jade 2', 'honey 3', 'wild'), never)).toBe('jade');
  });

  it('save the wild cards for later, and use them against somebody who is about to win', () => {
    const calm = tableWith([['wild', 'tomato 1', 'jade 2'], ['jade 3', 'jade 4', 'jade 6']], 'tomato 5');
    expect(chooseMove(calm, never)).toMatchObject({ do: 'throw', card: card('tomato 1') });
    const hurry = tableWith([['tomato +2', 'tomato 9', 'jade 2'], ['jade 3']], 'tomato 5');
    expect(chooseMove(hurry, never)).toMatchObject({ do: 'throw', card: card('tomato +2') });
  });

  it('do not look at the cards of the others: the move is the same whatever they have', () => {
    for (let seed = 1; seed < 60; seed++) {
      const table = deal([-1, -2, -3], 0, { stacking: seed % 2 === 0, together: seed % 3 === 0, untilFits: false }, seeded(seed));
      const other = structuredClone(table);
      // The same number of other cards in the other hands
      const hidden = [...other.hands[-2]!, ...other.hands[-3]!, ...other.pile].reverse();
      other.hands[-2] = hidden.splice(0, 7);
      other.hands[-3] = hidden.splice(0, 7);
      other.pile = hidden;
      expect(chooseMove(other, seeded(seed))).toEqual(chooseMove(table, seeded(seed)));
    }
  });

  it('play hundreds of rounds to the end, and no card is lost or made', () => {
    const wins = { bot: 0, chance: 0 };
    let turns = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const random = seeded(seed * 97);
      const seats = Array.from({ length: 2 + (seed % 5) }, (_, i) => -1 - i);
      const table = deal(seats, seed % seats.length, { stacking: seed % 3 === 0, together: seed % 2 === 0, untilFits: seed % 5 === 0 }, random);
      openRound(table, random);
      for (let i = 0; !table.result; i++) {
        if (i > 3000) throw new Error(`round ${seed} does not end`);
        const me = inTurn(table);
        // The first one in the list throws any card that fits, without thinking
        const options = playable(table, me);
        const any = options[random(Math.max(1, options.length))];
        const move = me !== -1 ? chooseMove(table, random)
          : any !== undefined ? { do: 'throw' as const, card: any, colour: COLOURS[random(4)]!, say: true } : { do: 'draw' as const };
        if (move.do === 'throw' && move.say) callLastCard(table, me);
        const done = move.do === 'throw' ? throwCard(table, me, move.card, move.colour, random)
          : move.do === 'draw' ? drawCard(table, me, random) : move.do === 'keep' ? keepCard(table, me) : doubtCard(table, me, random);
        if (!done) throw new Error(`not allowed: ${JSON.stringify(move)}`);
        if (new Set(total(table)).size !== 108 || total(table).length !== 108) throw new Error('a card is missing');
        turns += 1;
      }
      if (seats.length === 2) wins[table.result.winner === -1 ? 'chance' : 'bot'] += 1;
    }
    // Thinking helps, but it is a game of luck too
    expect(wins.bot).toBeGreaterThan(wins.chance);
    expect(turns / 400).toBeGreaterThan(15);
    expect(turns / 400).toBeLessThan(120);
  });
});
