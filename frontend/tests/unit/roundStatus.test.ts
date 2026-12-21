import { describe, expect, it } from 'vitest';
import { roundStatus, type RoundStatusInput } from '../../src/constants/roundStatus';

const status = (over: Partial<RoundStatusInput> = {}) => roundStatus({
  paused: false, waitingFor: [], retryMessage: '', isReveal: false, iAmDnf: false,
  hasPicked: false, pickCount: null, playerCount: 3, roundRunning: true, ...over,
});

describe('roundStatus', () => {
  it('ohjaa valitsemaan kierroksen ollessa käynnissä', () => {
    expect(status()).toEqual({ text: 'Valitse käsi ennen kuin aika loppuu', kind: 'info' });
    expect(status({ roundRunning: false }).text).toBeNull();
  });

  it('näyttää valinnan jälkeen, montako on valmiina', () => {
    expect(status({ hasPicked: true })).toEqual({ text: 'Valinta lukittu · 1/3 valmiina', kind: 'accent' });
    expect(status({ hasPicked: true, pickCount: { picked: 2, total: 2 } }).text).toBe('Valinta lukittu · 2/2 valmiina');
  });

  it('tauko on tärkeämpi kuin uusinta, ja uusinta tärkeämpi kuin paljastus', () => {
    const all = { waitingFor: ['Aino', 'Eero'], retryMessage: 'Tasapeli — uusi yritys!', isReveal: true, iAmDnf: true };
    expect(status({ ...all, paused: true })).toEqual({ text: 'Odotetaan, että Aino, Eero palaa…', kind: 'warn' });
    expect(status(all)).toEqual({ text: 'Tasapeli — uusi yritys!', kind: 'warn' });
    expect(status({ ...all, retryMessage: '' }).text).toBeNull();
  });
});
