import { describe, expect, it } from 'vitest';
import { roundProclamation } from '../../src/constants/proclamation';

describe('roundProclamation', () => {
  it('announces a draw when nobody won', () => {
    expect(roundProclamation([], false, 'Aino', null)).toEqual({ eyebrow: null, names: ['Tasapeli'], sub: 'Uusi kierros', tone: 'draw' });
    expect(roundProclamation(['Aino'], true, 'Aino', null).tone).toBe('draw');
  });

  it('congratulates me when I win alone', () => {
    expect(roundProclamation(['Aino'], false, 'Aino', 'Kivi murskaa sakset')).toEqual({
      eyebrow: null, names: ['Voitit!'], sub: 'Kivi murskaa sakset', tone: 'won',
    });
  });

  it('names the winner when someone else wins', () => {
    const p = roundProclamation(['Robo-Kalle'], false, 'Aino', null);
    expect(p.eyebrow).toBe('Kierroksen voittaja');
    expect(p.names).toEqual(['Robo-Kalle']);
    expect(p.tone).toBe('lost');
  });

  it('puts "Sinä" first in a shared win that includes me', () => {
    const p = roundProclamation(['Bitti-Liisa', 'Aino', 'Robo-Kalle'], false, 'Aino', null);
    expect(p.eyebrow).toBe('Jaettu voitto');
    expect(p.names).toEqual(['Sinä', 'Bitti-Liisa', 'Robo-Kalle']);
    expect(p.tone).toBe('won');
  });

  it('keeps the winners in order in a shared win without me', () => {
    const p = roundProclamation(['Bitti-Liisa', 'Robo-Kalle'], false, 'Aino', null);
    expect(p.names).toEqual(['Bitti-Liisa', 'Robo-Kalle']);
    expect(p.tone).toBe('lost');
  });
});
