import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HoldemView, News, OwnCards } from '../../../shared/holdem';
import Holdem from '../../src/pages/Holdem';
import { FakeSocket } from './fakeSocket';

const made = vi.hoisted(() => ({ socket: null as unknown, auth: { token: 't', user: { id: 1, username: 'Ville' }, logout: () => {} } }));
vi.mock('socket.io-client', () => ({ io: () => made.socket }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => made.auth }));
// jsdom has no graphics, so the hall only remembers what it was asked to show
const stage = vi.hoisted(() => ({ show: vi.fn(), setTurn: vi.fn(), setActive: vi.fn(), sitDown: vi.fn(), lookTo: vi.fn(), dispose: vi.fn() }));
vi.mock('../../src/cards/holdemStage', () => ({ createHoldemStage: () => stage, buildHoldem: (table: object) => table }));

class Observer {
  constructor(private tell: (entries: { contentRect: { width: number; height: number } }[]) => void) {}
  observe() { this.tell([{ contentRect: { width: 390, height: 760 } }]); }
  disconnect() {}
  unobserve() {}
}

const player = (userId: number, username: string) => ({ userId, username, isBot: userId < 0, connected: true });
const PLAYERS = [player(1, 'Ville'), player(2, 'Aino'), player(-1, 'Robo-Ron')];
const VIEW: HoldemView = {
  seats: [1, 2, -1], hand: 1, of: null, level: 1, blinds: { small: 10, big: 20 }, button: 1, small: 2, big: -1, chips: { 1: 1000, 2: 990, [-1]: 980 }, bets: { 2: 10, [-1]: 20 }, pots: [],
  dealt: [1, 2, -1], in: [1, 2, -1], shared: [], turn: null, raised: {}, said: {}, open: {}, wins: [], out: {}, stacks: {}, scores: { 1: 1000, 2: 990, [-1]: 980 }, news: [], helped: [], clock: { totalMs: 30_000, remainingMs: 28_000 },
};
const room = (phase: string, game: Partial<HoldemView> | null = {}, more: object = {}) => ({
  roomCode: 'ABCD', hostId: 1, solo: false, phase, settings: { game: 'tournament', hands: 10 }, players: PLAYERS, wins: {}, game: game && { ...VIEW, ...game }, paused: null, ...more,
});
const CAN = { call: 20, raise: { from: 40, most: 1000 } };
const own = (can: OwnCards['can'] = null, cards = ['Kh', 'Qh']): OwnCards => ({ cards, can });

describe('the page of Texas hold’em', () => {
  let socket: FakeSocket;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('ResizeObserver', Observer);
    localStorage.setItem('bowl-holdem-guide', 'seen');
    socket = new FakeSocket();
    made.socket = socket;
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); localStorage.clear(); });

  function open(state: object, mine: OwnCards | null = own()) {
    render(<MemoryRouter initialEntries={['/holdem/abcd']}><Routes><Route path="/holdem/:roomCode" element={<Holdem />} /></Routes></MemoryRouter>);
    socket.receive('connect');
    socket.receive('he:state', { ...state, mine, chat: [] });
  }
  // What the server tells after something has happened
  const tell = (state: object, mine: OwnCards | null = own()) => socket.receive('he:room', { ...state, mine });
  const sent = (event: string) => socket.sent.filter(m => m.event === event).map(m => m.payload);
  const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
  const press = (name: string | RegExp) => fireEvent.click(button(name));

  it('the host chooses between a tournament and a table game', () => {
    open(room('lobby', null), null);
    expect(screen.getByText(/The blinds begin at 10\/20 and rise every five hands/)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Table game/ }));
    expect(sent('he:settings')).toEqual([{ settings: { game: 'table' } }]);
    tell(room('lobby', null, { settings: { game: 'table', hands: 10 } }), null);
    fireEvent.click(screen.getByRole('radio', { name: '20 hands' }));
    expect(sent('he:settings')).toEqual([{ settings: { game: 'table' } }, { settings: { hands: 20 } }]);
    press('Deal the cards');
    expect(sent('he:start')).toHaveLength(1);
  });

  it('folds, calls or raises on the own turn, and only once', () => {
    open(room('bet', { turn: 1 }), own(CAN));
    expect(screen.getByText('King and queen, both hearts')).toBeTruthy();
    press('Call20');
    // A second press before the server has answered does nothing
    expect(button('Fold').disabled).toBe(true);
    press('Fold');
    expect(sent('he:call')).toHaveLength(1);
    expect(sent('he:fold')).toHaveLength(0);
    act(() => vi.advanceTimersByTime(1600));
    press('Fold');
    expect(sent('he:fold')).toHaveLength(1);
    tell(room('bet', { turn: 2, in: [2, -1], said: { 1: { act: 'fold', to: 0 } } }));
    expect(screen.getByText('You folded. You are back in the next hand.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Fold' })).toBeNull();
  });

  it('chooses how much to raise', () => {
    open(room('bet', { turn: 1 }), own(CAN));
    press('Raise');
    expect(button('Least40').getAttribute('aria-pressed')).toBe('true');
    // The pot is counted after the call: 30 on the table and the 20 that the call costs
    press('Pot70');
    press('20 more');
    press('Raise to90');
    expect(sent('he:raise')).toEqual([{ to: 90 }]);
    // On a new turn the buttons are the usual ones again
    tell(room('bet', { turn: 1, bets: {}, shared: ['2c', '7d', '9h'], pots: [{ amount: 270, for: [1, 2, -1] }] }), own({ call: 0, raise: { from: 20, most: 910 } }));
    expect(button('Check')).toBeTruthy();
    press('Bet');
    press('Half pot140');
    press('Bet140');
    expect(sent('he:raise')).toEqual([{ to: 90 }, { to: 140 }]);
  });

  it('a call that takes all the chips is told as an all-in', () => {
    open(room('bet', { turn: 1, chips: { ...VIEW.chips, 1: 300 }, bets: { 2: 600 } }), own({ call: 300, raise: null }));
    expect(button('All in300')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Raise|Bet/ })).toBeNull();
  });

  it('a move that was chosen ahead checks when it is free and folds when it is not', () => {
    open(room('bet', { turn: 2 }));
    press(/^Check or fold/);
    expect(button(/^Check or fold/).getAttribute('aria-pressed')).toBe('true');
    tell(room('bet', { turn: 1 }), own(CAN));
    act(() => vi.advanceTimersByTime(500));
    expect(sent('he:fold')).toHaveLength(1);
    // It holds for one decision only
    tell(room('bet', { turn: 2, shared: ['2c', '7d', '9h'] }));
    expect(button(/^Check or fold/).getAttribute('aria-pressed')).toBe('false');
    press(/^Check or fold/);
    tell(room('bet', { turn: 1, shared: ['2c', '7d', '9h'] }), own({ call: 0, raise: null }));
    act(() => vi.advanceTimersByTime(500));
    expect(sent('he:call')).toHaveLength(1);
    expect(sent('he:fold')).toHaveLength(1);
  });

  it('the bowl gives a hint only when it is asked', () => {
    open(room('bet', { turn: 1 }), own(CAN, ['Kh', 'Kd']));
    expect(screen.queryByRole('region', { name: 'Hint from the bowl' })).toBeNull();
    press('Need a hint? Tap me.');
    const hint = screen.getByRole('region', { name: 'Hint from the bowl' });
    expect(within(hint).getByText('Pair of kings')).toBeTruthy();
    expect(within(hint).getByText(/% to win$/)).toBeTruthy();
    expect(button('Raise').className).toContain('good');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Hint from the bowl' })).toBeNull();
    // The way to it is told only once
    expect(screen.queryByRole('button', { name: 'Need a hint? Tap me.' })).toBeNull();
  });

  it('the way to the hints goes away by itself', () => {
    open(room('bet', { turn: 1 }), own(CAN));
    expect(button('Need a hint? Tap me.')).toBeTruthy();
    act(() => vi.advanceTimersByTime(8_000));
    expect(screen.queryByRole('button', { name: 'Need a hint? Tap me.' })).toBeNull();
    expect(button('Ask the bowl for a hint')).toBeTruthy();
  });

  it('the hints and the name of the hand can be turned off', () => {
    open(room('bet', { turn: 1 }), own(CAN));
    press('Hands and words');
    const help = screen.getByRole('region', { name: 'Hands and words' });
    expect(within(help).getAllByRole('listitem')[0]!.textContent).toContain('Royal flush');
    fireEvent.click(within(help).getByRole('switch', { name: /Hints from the bowl/ }));
    fireEvent.click(within(help).getByRole('switch', { name: /Name my hand/ }));
    expect(screen.queryByRole('button', { name: 'Need a hint? Tap me.' })).toBeNull();
    expect(screen.queryByText('King and queen, both hearts')).toBeNull();
    expect(sent('he:pause')).toEqual([]);
  });

  it('tells who wins the pot and with what', () => {
    const news: News[] = [{ n: 1, kind: 'win', win: { by: 2, amount: 140, name: 'Pair of aces' } }];
    const end = { shared: ['2c', '7d', '9h', 'Jc', '3s'], open: { 2: ['Ah', 'Ad'] }, wins: [{ by: 2, amount: 140, name: 'Pair of aces' }], news };
    open(room('show', { ...end, wins: [], news: [] }));
    tell(room('end', end));
    expect(screen.getByText('Aino wins 140')).toBeTruthy();
    expect(screen.getAllByText('Pair of aces').length).toBeGreaterThan(0);
    tell(room('end', { ...end, open: {}, wins: [{ by: 1, amount: 60, name: null }] }));
    expect(screen.getByText('You win 60')).toBeTruthy();
    expect(screen.getByText('Everybody else folded')).toBeTruthy();
    tell(room('end', { ...end, wins: [{ by: 2, amount: 70, name: 'Pair of aces' }, { by: 1, amount: 70, name: 'Pair of aces' }], open: { 1: ['As', 'Ac'], 2: ['Ah', 'Ad'] } }), own(null, ['As', 'Ac']));
    expect(screen.getByText('You and Aino share 140')).toBeTruthy();
    // After the last hand there is no next one
    expect(screen.getByText('The next hand comes soon')).toBeTruthy();
    tell(room('end', { ...end, out: { 1: 3 } }));
    expect(screen.getByText('The next hand comes soon')).toBeTruthy();
    tell(room('end', { ...end, hand: 10, of: 10 }));
    expect(screen.getByText('The results come next')).toBeTruthy();
    tell(room('end', { ...end, out: { 1: 2, 2: 3 } }));
    expect(screen.getByText('The results come next')).toBeTruthy();
  });

  it('a tournament ends with places, and a table game with what everybody won or lost', () => {
    open(room('end', { hand: 23 }));
    tell(room('over', { hand: 23, chips: { 1: 3000, 2: 0, [-1]: 0 }, scores: { 1: 3000, 2: 0, [-1]: 0 }, out: { 2: 2, [-1]: 3 } }));
    expect(screen.getByRole('heading', { name: 'You win!' })).toBeTruthy();
    expect(screen.getByText('All 3,000 chips in 23 hands')).toBeTruthy();
    tell(room('over', { hand: 10, of: 10, scores: { 1: -400, 2: 1400, [-1]: -1000 }, stacks: { 1: 0, 2: 0, [-1]: 1 } }));
    expect(screen.getByText('+1,400')).toBeTruthy();
    expect(screen.getByText('−400')).toBeTruthy();
    expect(screen.getByText('1 new stack')).toBeTruthy();
    press('Deal again');
    expect(sent('he:start')).toHaveLength(1);
  });

  it('a player who is too slow is helped until they are back', () => {
    open(room('bet', { turn: 1, helped: [1] }), own(CAN));
    expect(screen.getByText('The game checks and folds for you')).toBeTruthy();
    press('I’m here');
    expect(sent('he:back')).toHaveLength(1);
  });

  it('the guide opens only once', () => {
    localStorage.clear();
    open(room('lobby', null), null);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'How to play' })).getByRole('button', { name: 'Skip' }));
    expect(localStorage.getItem('bowl-holdem-guide')).toBe('seen');
  });
});
