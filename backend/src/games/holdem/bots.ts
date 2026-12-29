import { CHIP, potOf } from '../../../../shared/holdem';
import { chanceToWin, isUnbeatable } from '../../../../shared/poker';
import type { Random } from '../shuffle';
import { optionsOf, potsOf, stillIn, type Move, type Table } from './table';

// Texas hold'em: how a bot decides. It knows only what a player in its place would know: the own cards, the shared ones, and
// how the others have bet. It estimates its chance to win, compares that with the price, and bluffs now and then.

// How many times the rest of the cards are imagined. The hints of the players use more (shared/poker.ts).
const IMAGINED = 260;

// careful: how much better than the price the chance must be. eager: how often it bets and raises. bluff: out of a hundred.
interface Temper { careful: number; eager: number; bluff: number }
const TEMPERS: readonly Temper[] = [
  { careful: 0.05, eager: 60, bluff: 6 }, { careful: 0.01, eager: 80, bluff: 13 }, { careful: 0.0, eager: 40, bluff: 4 },
  { careful: 0.07, eager: 75, bluff: 9 }, { careful: 0.03, eager: 55, bluff: 16 }, { careful: 0.02, eager: 70, bluff: 7 },
];
export const temperOf = (botId: number) => TEMPERS[(-1 - botId) % TEMPERS.length]!;

const outOf100 = (random: Random, chance: number) => random(100) < chance;
const round = (amount: number) => Math.round(amount / CHIP) * CHIP;

// How good the cards are among so many: 0 is as good as anybody's, and 1 wins always
const above = (chance: number, rivals: number) => { const equal = 1 / (rivals + 1); return (chance - equal) / (1 - equal); };

export function chooseMove(table: Table, me: number, random: Random, estimate = chanceToWin): Move {
  const can = optionsOf(table, me)!;
  const { careful, eager, bluff } = temperOf(me);
  const own = table.cards[me]!;
  const { shared, chips, blinds } = table;
  const rivals = stillIn(table).filter(id => id !== me);
  const chance = estimate(own, shared, rivals.map(id => table.raised[id]!), () => random(1_000_000) / 1_000_000, IMAGINED);
  const pot = potOf({ pots: potsOf(table), bets: table.bets });
  const good = above(chance, rivals.length);
  const sure = shared.length === 5 && isUnbeatable(own, shared);

  // From half of the pot to a little over it, and before the shared cards two or three big blinds more than the price
  const raise = (): Move | null => {
    if (!can.raise) return null;
    const size = shared.length === 0 ? blinds.big * (2 + random(2)) : (pot + can.call) * (0.5 + random(60) / 100);
    const to = Math.max(can.raise.from, round(table.price + size));
    // With most of the chips in, the rest go too
    const all = to - table.bets[me]! >= chips[me]! * 0.6;
    if (all && !sure && good < 0.42) return null;
    return { do: 'raise', to: all ? can.raise.most : Math.min(to, can.raise.most) };
  };

  if (can.call === 0) {
    const strong = good > 0.2 && outOf100(random, sure ? 95 : eager);
    // A bluff works best against few
    const lies = shared.length > 0 && rivals.length <= 2 && outOf100(random, bluff);
    return ((strong || lies) && raise()) || { do: 'call' };
  }
  if (sure) return raise() ?? { do: 'call' };
  // The more of the own chips it costs, the surer the bot wants to be. A bet says that somebody has something.
  const heavy = can.call / (chips[me]! + table.bets[me]!);
  const price = can.call / (pot + can.call);
  const wanted = price + careful + heavy * 0.08;
  // With few chips left, waiting costs more than playing a decent hand
  if (shared.length === 0 && chips[me]! <= blinds.big * 7 && good > 0.12) return can.raise ? { do: 'raise', to: can.raise.most } : { do: 'call' };
  // Two players do not raise each other forever with a hand that is only good
  const war = table.raised[me]! + Math.max(0, ...rivals.map(id => table.raised[id]!));
  if (good > 0.34 + war * 0.1 && outOf100(random, eager)) return raise() ?? { do: 'call' };
  if (chance >= wanted) return { do: 'call' };
  if (heavy < 0.12 && rivals.length <= 2 && outOf100(random, bluff / 3)) return raise() ?? { do: 'fold' };
  return { do: 'fold' };
}
