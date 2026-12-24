import { createHash } from 'crypto';
import { describe, expect, it } from 'vitest';
import {
  createPractice, createReader, handAfter, HANDS, habitsOf, outcomeOf, packMoves, PRACTICE_ROUNDS, sealOf, styleOf, unpackMoves, type Hand, type Move,
} from '../../../shared/mind';

// The same row of numbers every time, so that the results of the tests do not depend on luck
function dice(seed = 1) {
  let a = seed;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
// Plays practice games as somebody who chooses the next hand from the earlier rounds
async function play(next: (moves: readonly Move[], random: () => number) => Hand, games: number) {
  const random = dice(7);
  let [won, lost] = [0, 0];
  for (let g = 0; g < games; g++) {
    const practice = await createPractice(random);
    for (let i = 0; i < PRACTICE_ROUNDS; i++) {
      const { end } = await practice.play(next(practice.moves, random));
      if (end) { won += end.won; lost += end.lost; }
    }
  }
  return { won: won / games, lost: lost / games };
}
const any = (random: () => number) => HANDS[Math.floor(random() * 3)]!;

describe('rock, paper and scissors', () => {
  it('the next hand always beats the one before it', () => {
    expect(HANDS.map(h => handAfter(h))).toEqual(['paper', 'scissors', 'rock']);
    expect(outcomeOf('paper', 'rock')).toBe('win');
    expect(outcomeOf('rock', 'paper')).toBe('loss');
    expect(outcomeOf('rock', 'scissors')).toBe('win');
    expect(outcomeOf('rock', 'rock')).toBe('draw');
  });
});

describe('the bowl of the practice game', () => {
  it('has nothing to go by at first', () => {
    expect(createReader().guess()).toBeNull();
  });

  it('beats a player who always plays the same hand, or goes round in the same order', async () => {
    for (const next of [(): Hand => 'rock', (moves: readonly Move[]): Hand => HANDS[moves.length % 3]!]) {
      const { won, lost } = await play(next, 40);
      expect(lost).toBeGreaterThan(won + 15);
    }
  });

  it('beats a player who usually changes the hand after losing and keeps it after winning', async () => {
    const { won, lost } = await play((moves, random) => {
      const last = moves[moves.length - 1];
      if (!last || random() < 0.25) return any(random);
      return last.outcome === 'win' ? last.hand : handAfter(last.hand);
    }, 200);
    expect(lost).toBeGreaterThan(won + 3);
  });

  it('cannot beat plain luck', async () => {
    const { won, lost } = await play((_moves, random) => any(random), 400);
    expect(Math.abs(won - lost)).toBeLessThan(0.8);
  });

  it('locks its hand before the player picks, and the seal can be opened after it', async () => {
    const practice = await createPractice();
    let seal = practice.seal;
    for (let i = 1; i <= PRACTICE_ROUNDS; i++) {
      const reply = await practice.play('rock');
      expect(createHash('sha256').update(`${reply.hand}:${reply.salt}`).digest('hex')).toBe(seal);
      expect(await sealOf(handAfter(reply.hand), reply.salt)).not.toBe(seal);
      expect(reply.round).toBe(i);
      seal = reply.seal;
    }
    expect(seal).toBeNull();
  });
});

const game = (text: string) => unpackMoves(text);

describe('habits', () => {
  it('are found when they are clear', () => {
    const rocks = habitsOf([game('Rr1Rr1Rr1Rr1Rr1Rr1')]);
    expect(rocks[0]).toMatchObject({ what: 'favourite', hand: 'rock', share: 1, all: 18 });
    // Moves on one step after every loss
    const climber = habitsOf([game('rpsrpsrpsrpsrpsrps')]);
    expect(climber.map(h => `${h.what} ${h.after}`)).toContain('up loss');
    expect(climber.map(h => h.what)).toContain('change');
  });

  it('are not made up from a few rounds or from plain luck', () => {
    expect(habitsOf([game('Rr1R')])).toEqual([]);
    const random = dice(3);
    let found = 0;
    for (let g = 0; g < 200; g++) {
      found += habitsOf([Array.from({ length: 30 }, () => ({ hand: any(random), outcome: outcomeOf(any(random), any(random)) }))]).length;
    }
    expect(found / 200).toBeLessThan(0.15);
  });

  it('do not mix the last hand of a game with the first of the next one', () => {
    // Every game ends with a lost rock, and the next one starts with paper
    expect(habitsOf(Array.from({ length: 12 }, () => game('Pr'))).map(h => h.after)).not.toContain('loss');
  });
});

describe('how a person plays', () => {
  it('is told when there are enough rounds', () => {
    expect(styleOf([game('Rr1')])).toEqual({ rounds: 3, readable: null, habits: [] });
    const style = styleOf([game('Rr1'.repeat(10))]);
    expect(style.readable).toBeGreaterThan(0.9);
    expect(style.habits).toHaveLength(3);
  });

  it('a person who plays by luck is hard to read', () => {
    const random = dice(5);
    const { readable } = styleOf([Array.from({ length: 600 }, () => { const hand = any(random); return { hand, outcome: outcomeOf(hand, any(random)) }; })]);
    expect(readable).toBeGreaterThan(0.26);
    expect(readable).toBeLessThan(0.4);
  });
});

it('a game is packed into one letter for each round', () => {
  const moves = game('RPSrps123');
  expect(moves.slice(0, 3).map(m => m.outcome)).toEqual(['win', 'win', 'win']);
  expect(moves[7]).toEqual({ hand: 'paper', outcome: 'draw' });
  expect(packMoves(moves)).toBe('RPSrps123');
  expect(unpackMoves('R?x')).toHaveLength(1);
});
