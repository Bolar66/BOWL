import { describe, expect, it } from 'vitest';
import { missedText, roundStatus, type RoundStatusInput } from '../../src/constants/roundStatus';

const status = (over: Partial<RoundStatusInput> = {}) => roundStatus({
  paused: false, waitingFor: [], retryMessage: '', isReveal: false, iAmDnf: false, outOfDecider: false,
  hasPicked: false, pickCount: null, playerCount: 3, roundRunning: true, ...over,
});

describe('roundStatus', () => {
  it('tells the player to pick while a round is running', () => {
    expect(status()).toEqual({ text: 'Pick a hand before time runs out', kind: 'info' });
    expect(status({ roundRunning: false }).text).toBeNull();
  });

  it('shows after the pick how many players are ready', () => {
    expect(status({ hasPicked: true })).toEqual({ text: 'Locked in, 1/3 ready', kind: 'accent' });
    expect(status({ hasPicked: true, pickCount: { picked: 2, total: 2 } }).text).toBe('Locked in, 2/2 ready');
  });

  it('tells apart a round without hearts and a deciding round between others', () => {
    expect(status({ iAmDnf: true }).text).toBe('Out of hearts. You’re watching this round.');
    expect(status({ iAmDnf: true, outOfDecider: true }).text).toBe('You’re watching the tiebreaker');
  });

  it('a pause comes before a replay, and a replay before the reveal', () => {
    const all = { waitingFor: ['Aino', 'Eero'], retryMessage: 'A draw. Try again!', isReveal: true, iAmDnf: true };
    expect(status({ ...all, paused: true })).toEqual({ text: 'Waiting for Aino, Eero to come back…', kind: 'warn' });
    expect(status(all)).toEqual({ text: 'A draw. Try again!', kind: 'warn' });
    expect(status({ ...all, retryMessage: '' }).text).toBeNull();
  });
});

describe('missedText', () => {
  it('tells who lost a heart and what follows', () => {
    expect(missedText({ names: ['Ville'], noHearts: [], retry: true }, 'Ville')).toBe('Out of time: you lose a heart. Try again!');
    expect(missedText({ names: ['Aino', 'Ville'], noHearts: [], retry: false }, 'Ville')).toBe('Out of time: a random hand cost you and Aino a heart');
  });

  it('a player without hearts does not lose one and gets no hand', () => {
    expect(missedText({ names: ['Aino'], noHearts: ['Aino'], retry: false }, 'Ville')).toBe('Out of time and hearts: Aino sits out');
    expect(missedText({ names: ['Aino', 'Ville'], noHearts: ['Ville'], retry: false }, 'Ville'))
      .toBe('Out of time: a random hand cost Aino a heart, you sit out');
  });

  it('with two players the round is played again if one of them still had a heart', () => {
    expect(missedText({ names: ['Aino', 'Ville'], noHearts: ['Ville'], retry: true }, 'Ville')).toBe('Out of time: Aino loses a heart. Try again!');
    expect(missedText({ names: ['Ville'], noHearts: ['Ville'], retry: true }, 'Ville')).toBe('Out of time and hearts: you lose the round');
  });
});
