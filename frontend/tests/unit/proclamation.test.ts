import { describe, expect, it } from 'vitest';
import { roundProclamation } from '../../src/constants/proclamation';

describe('roundProclamation', () => {
  it('announces a draw when nobody won', () => {
    expect(roundProclamation([], false, 'Aino', null)).toEqual({ eyebrow: null, names: ['Draw'], sub: 'New round', tone: 'draw' });
    expect(roundProclamation(['Aino'], true, 'Aino', null).tone).toBe('draw');
  });

  it('congratulates me when I win alone', () => {
    expect(roundProclamation(['Aino'], false, 'Aino', 'Rock crushes scissors')).toEqual({
      eyebrow: null, names: ['You win!'], sub: 'Rock crushes scissors', tone: 'won',
    });
  });

  it('names the winner when someone else wins', () => {
    const p = roundProclamation(['Robo-Ron'], false, 'Aino', null);
    expect(p.eyebrow).toBe('Round winner');
    expect(p.names).toEqual(['Robo-Ron']);
    expect(p.tone).toBe('lost');
  });

  it('puts "You" first in a shared win that includes me', () => {
    const p = roundProclamation(['Bit-Betty', 'Aino', 'Robo-Ron'], false, 'Aino', null);
    expect(p.eyebrow).toBe('Shared win');
    expect(p.names).toEqual(['You', 'Bit-Betty', 'Robo-Ron']);
    expect(p.tone).toBe('won');
  });

  it('keeps the winners in order in a shared win without me', () => {
    const p = roundProclamation(['Bit-Betty', 'Robo-Ron'], false, 'Aino', null);
    expect(p.names).toEqual(['Bit-Betty', 'Robo-Ron']);
    expect(p.tone).toBe('lost');
  });
});
