import { describe, expect, it } from 'vitest';
import { roundStatus, type RoundStatusInput } from '../../src/constants/roundStatus';

const status = (over: Partial<RoundStatusInput> = {}) => roundStatus({
  paused: false, waitingFor: [], retryMessage: '', isReveal: false, iAmDnf: false, outOfDecider: false,
  hasPicked: false, pickCount: null, playerCount: 3, roundRunning: true, ...over,
});

describe('roundStatus', () => {
  it('tells the player to pick while a round is running', () => {
    expect(status()).toEqual({ text: 'Valitse käsi ennen kuin aika loppuu', kind: 'info' });
    expect(status({ roundRunning: false }).text).toBeNull();
  });

  it('shows after the pick how many players are ready', () => {
    expect(status({ hasPicked: true })).toEqual({ text: 'Valinta lukittu, 1/3 valmiina', kind: 'accent' });
    expect(status({ hasPicked: true, pickCount: { picked: 2, total: 2 } }).text).toBe('Valinta lukittu, 2/2 valmiina');
  });

  it('tells apart a round without hearts and a deciding round between others', () => {
    expect(status({ iAmDnf: true }).text).toBe('Sydämet loppuivat — katsot tämän kierroksen sivusta');
    expect(status({ iAmDnf: true, outOfDecider: true }).text).toBe('Katsot ratkaisukierrosta sivusta');
  });

  it('a pause comes before a replay, and a replay before the reveal', () => {
    const all = { waitingFor: ['Aino', 'Eero'], retryMessage: 'Tasapeli — uusi yritys!', isReveal: true, iAmDnf: true };
    expect(status({ ...all, paused: true })).toEqual({ text: 'Odotetaan, että Aino, Eero palaa…', kind: 'warn' });
    expect(status(all)).toEqual({ text: 'Tasapeli — uusi yritys!', kind: 'warn' });
    expect(status({ ...all, retryMessage: '' }).text).toBeNull();
  });
});
