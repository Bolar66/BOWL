import { describe, expect, it } from 'vitest';
import { clampWinsRequired, determineWinners, sanitizeSettings, symbolsFor } from '../../src/games/kpsl/rules';

const play = (mode: 'classic' | 'extended', ...symbols: (string | null)[]) =>
  determineWinners(symbols.map((symbol, i) => ({ userId: i + 1, symbol })), mode);

describe('determineWinners: klassinen', () => {
  it.each([
    ['rock', 'scissors'], ['paper', 'rock'], ['scissors', 'paper'],
  ])('%s voittaa: %s', (winner, loser) => {
    expect(play('classic', winner, loser)).toEqual({ winnerUserIds: [1], isDraw: false });
    expect(play('classic', loser, winner)).toEqual({ winnerUserIds: [2], isDraw: false });
  });

  it('sama käsi on tasapeli', () => {
    expect(play('classic', 'rock', 'rock').isDraw).toBe(true);
  });

  it('kaikki kolme kättä esillä on tasapeli', () => {
    expect(play('classic', 'rock', 'paper', 'scissors').isDraw).toBe(true);
  });

  it('monen pelaajan pelissä kaikki voittavan käden valinneet voittavat', () => {
    expect(play('classic', 'rock', 'scissors', 'rock', 'scissors')).toEqual({ winnerUserIds: [1, 3], isDraw: false });
  });

  it('valitsematta jättänyt (null) ei vaikuta tulokseen', () => {
    expect(play('classic', 'paper', null)).toEqual({ winnerUserIds: [1], isDraw: false });
    expect(play('classic', null, null)).toEqual({ winnerUserIds: [], isDraw: true });
  });
});

describe('determineWinners: Lisko–Spock', () => {
  it.each([
    ['rock', 'lizard'], ['paper', 'spock'], ['scissors', 'lizard'], ['lizard', 'spock'], ['lizard', 'paper'],
    ['spock', 'scissors'], ['spock', 'rock'],
  ])('%s voittaa: %s', (winner, loser) => {
    expect(play('extended', loser, winner)).toEqual({ winnerUserIds: [2], isDraw: false });
  });

  it('jokainen käsi voittaa täsmälleen kaksi muuta', () => {
    const symbols = symbolsFor('extended');
    for (const a of symbols) {
      const beaten = symbols.filter(b => b !== a && play('extended', a, b).winnerUserIds[0] === 1);
      expect(beaten, a).toHaveLength(2);
    }
  });
});

describe('asetukset', () => {
  it('kelvottomat arvot korvataan oletuksilla ja rajataan', () => {
    expect(sanitizeSettings({ mode: 'hack', winsRequired: 99, speed: 1, firstRoundSeconds: 1, laterRoundSeconds: 'x', roundGap: 50 }))
      .toEqual({ mode: 'classic', winsRequired: 10, speed: 'fast', firstRoundSeconds: 5, laterRoundSeconds: 8, roundGap: 10 });
    expect(sanitizeSettings(null)).toEqual({ mode: 'classic', winsRequired: 3, speed: 'fast', firstRoundSeconds: 15, laterRoundSeconds: 8, roundGap: 5 });
  });
  it('voittoraja on 1–10', () => {
    expect(clampWinsRequired(0)).toBe(1);
    expect(clampWinsRequired(5)).toBe(5);
  });
});
