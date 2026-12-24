import { describe, expect, it } from 'vitest';
import { think } from '../../../shared/otto';
import { chooseShot } from '../../src/games/shuffleboard/bot';
import {
  BOT_LEVELS, count, isPossible, PHYSICS, play, settle, speedFor, stoneOf, stopsAt, TABLE, throwOf, WEIGHTS, worthOf, type Shot, type Stone, type Team,
} from '../../../shared/shuffleboard';

const at = (team: Team, x: number, y: number): Stone => ({ team, x, y, vx: 0, vy: 0, spin: 0, state: 'in' });
// Straight ahead, so hard that the weight stops at y on an empty table
const to = (y: number, x = 0, spin = 0): Shot => throwOf(x, 5, 0, speedFor(y - 5), spin);
const slide = (shot: Shot) => play([], 0, shot).stones[0]!;

describe('the slide of a weight', () => {
  it('goes four times as far with twice the speed', () => {
    for (const speed of [3, 4, 5]) {
      const [near, far] = [slide(throwOf(0, 0.5, 0, speed / 2, 0)), slide(throwOf(0, 0.5, 0, speed, 0))];
      expect((far.y - 0.5) / (near.y - 0.5)).toBeCloseTo(4, 1);
    }
    expect(slide(to(24)).y).toBeCloseTo(stopsAt(speedFor(19), 5), 1);
  });

  it('drifts towards the middle along either edge by one to two inches, and the table does not lean', () => {
    const [left, right] = [slide(to(26, -1.7)), slide(to(26, 1.7))];
    expect(left.x).toBe(-right.x);
    const inches = ((1.7 - right.x) * 12.75) / 2.54;
    expect(inches).toBeGreaterThan(1);
    expect(inches).toBeLessThan(2);
    expect(slide(to(26)).x).toBe(0);
  });

  it('bends with a spin, most of all near the end', () => {
    const [none, some, much] = [0, 1, 3].map(spin => slide(to(25, 0, spin)).x) as [number, number, number];
    expect(none).toBe(0);
    expect(some).toBeGreaterThan(0.3);
    expect(much).toBeGreaterThan(some * 2);
    expect(slide(to(25, 0, -3)).x).toBe(-much);
  });

  it('falls over the end when it is too fast, and is taken away when it is too slow', () => {
    expect(slide(to(30)).state).toBe('gutter');
    expect(slide(to(15)).state).toBe('short');
    expect(slide(to(22)).state).toBe('in');
  });
});

describe('a hit', () => {
  it('sends the other weight on in the same direction however hard it is', () => {
    const angles = [4, 6, 9, 12].map(speed => {
      const thrown = stoneOf(0, throwOf(0.2, 5, 0, speed, 0));
      const target = at(1, 0, 8);
      let angle = 0;
      settle([thrown, target], what => { if (what === 'hit' && !angle) angle = target.vx / target.vy; });
      return angle;
    });
    for (const a of angles) expect(a).toBeCloseTo(angles[0]!, 2);
  });

  it('tells how many weights fell because of it', () => {
    const before = [at(1, 0, 27.4), at(0, 1.2, 26)];
    const { stones, knocked, lost, hanger } = play(before, 0, throwOf(0, 5, 0, 12, 0));
    expect(stones[0]!.state).toBe('gutter');
    expect(before[0]!.state).toBe('in');
    expect([knocked, lost, hanger]).toEqual([1, 0, null]);
  });

  it('a weight that comes to hang over the end is told only once', () => {
    let shot = to(27.9);
    for (let y = 27.7; slide(shot).y + PHYSICS.size <= TABLE.end; y += 0.02) shot = to(y);
    const first = play([], 1, shot);
    expect(first.hanger).toBe(0);
    expect(worthOf(first.stones[0]!)).toBe(4);
    expect(play(first.stones, 0, to(20, 1.5)).hanger).toBeNull();
  });
});

describe('the points of a round', () => {
  it('only the side nearest the end scores, for the weights ahead of the best of the other side', () => {
    const stones = [at(0, 0, 27.2), at(0, 1, 26), at(1, -1, 25.9), at(0, 0.5, 24), at(1, 0, 20)];
    expect(count(stones)).toMatchObject({ team: 0, points: 3 + 2 });
  });
  it('a weight on a line is worth the smaller number', () => {
    expect([TABLE.three, TABLE.two].map(y => worthOf(at(0, 0, y + PHYSICS.size - 0.01)))).toEqual([2, 1]);
    expect([TABLE.three, TABLE.two].map(y => worthOf(at(0, 0, y + PHYSICS.size)))).toEqual([3, 2]);
  });
  it('nobody scores on an empty table', () => {
    expect(count([{ ...at(0, 0, 27), state: 'gutter' }])).toEqual({ team: null, points: 0, stones: [] });
  });
});

describe('the throws that are accepted', () => {
  it('everything that a hand can do is possible, and nothing else', () => {
    for (let i = 0; i < 2000; i++) {
      const [x, y, vx, vy, spin] = [0, 0, 0, 0, 0].map(() => (Math.random() - 0.5) * 60) as Shot;
      expect(isPossible(throwOf(x, y, vx, vy, spin))).toBe(true);
    }
    const good = to(26);
    const change = (i: number, value: number) => good.map((v, k) => (k === i ? value : v)) as Shot;
    for (const bad of [change(0, 1800), change(1, 9400), change(1, 0), change(3, 13_100), change(3, -1), change(4, 4)]) expect(isPossible(bad)).toBe(false);
  });
});

describe('Otto', () => {
  it('throws possible throws on every level, and mostly takes the lead when it plays well', async () => {
    const stones = [at(0, 0.3, 26), at(1, -0.5, 24)];
    for (const level of BOT_LEVELS) {
      let leads = 0;
      for (let game = 0; game < 20; game++) {
        const shot = await chooseShot(stones, 1, 1, level);
        expect(isPossible(shot)).toBe(true);
        if (count(play(stones, 1, shot).stones).team === 1) leads++;
      }
      if (level === 'hard') expect(leads).toBeGreaterThanOrEqual(12);
    }
  });

  it('gives others a turn between its thoughts, and does not change the table', () => {
    const stones = [at(0, 0, 27)];
    const thinking = think(stones, 1, WEIGHTS, 'fair');
    let pauses = 0;
    while (!thinking.next().done) pauses++;
    expect(pauses).toBe(30 + 5 * 6);
    expect(stones).toEqual([at(0, 0, 27)]);
  });
});
