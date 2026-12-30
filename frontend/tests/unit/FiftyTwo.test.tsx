import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FiftyTwoView, News, OwnHand, Score } from '../../../shared/fiftyTwo';
import FiftyTwo from '../../src/pages/FiftyTwo';
import { FakeSocket } from './fakeSocket';

const made = vi.hoisted(() => ({ socket: null as unknown, auth: { token: 't', user: { id: 1, username: 'Ville' }, logout: () => {} } }));
vi.mock('socket.io-client', () => ({ io: () => made.socket }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => made.auth }));
// jsdom has no graphics, so the kitchen only remembers what it was asked to show
const stage = vi.hoisted(() => ({ show: vi.fn(), setTurn: vi.fn(), setActive: vi.fn(), sitDown: vi.fn(), dispose: vi.fn() }));
vi.mock('../../src/cards/fiftyTwoStage', () => ({ createFiftyTwoStage: () => stage, buildFiftyTwo: (table: object) => table, thrillsOf: () => 0 }));

class Observer {
  constructor(private tell: (entries: { contentRect: { width: number; height: number } }[]) => void) {}
  observe() { this.tell([{ contentRect: { width: 390, height: 760 } }]); }
  disconnect() {}
  unobserve() {}
}

const player = (userId: number, username: string) => ({ userId, username, isBot: userId < 0, connected: true });
const PLAYERS = [player(1, 'Ville'), player(2, 'Aino'), player(-1, 'Robo-Ron')];
const KINGS = ['Kh', 'Kd', '9s', '5c', '2h'];
const FIVE = [0, 1, 2, 3, 4];
const VIEW: FiftyTwoView = {
  seats: [1, 2, -1], dealer: 2, deal: 1, round: 1, backs: { 1: FIVE, 2: FIVE, [-1]: FIVE }, pack: 37, ready: [], swapped: {}, said: {}, told: 0, turn: null, trick: [], played: { 1: [], 2: [], [-1]: [] },
  open: null, news: [], results: [], scores: { 1: 3, 2: 40, [-1]: 12 }, helped: [], clock: { totalMs: 30_000, remainingMs: 28_000 },
};
const room = (phase: string, game: Partial<FiftyTwoView> | null = {}, more: object = {}) => ({
  roomCode: 'ABCD', hostId: 1, solo: false, phase, settings: {}, players: PLAYERS, wins: {}, game: game && { ...VIEW, ...game }, paused: null, ...more,
});
const own = (hand = KINGS, swap: string[] | null = null): OwnHand => ({ hand, swap });
const score = (more: Partial<Score>): Score => ({ what: 'hand', round: 1, winners: [2], points: 1, kind: 1, name: null, ...more });

describe('the page of 52', () => {
  let socket: FakeSocket;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('ResizeObserver', Observer);
    localStorage.setItem('bowl-fifty-two-guide', 'seen');
    socket = new FakeSocket();
    made.socket = socket;
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

  function open(state: object, mine: OwnHand | null = own()) {
    render(<MemoryRouter initialEntries={['/fifty-two/abcd']}><Routes><Route path="/fifty-two/:roomCode" element={<FiftyTwo />} /></Routes></MemoryRouter>);
    socket.receive('connect');
    socket.receive('ft:state', { ...state, mine, chat: [] });
  }
  // What the server tells after something has happened
  const tell = (state: object, mine: OwnHand | null = own()) => socket.receive('ft:room', { ...state, mine });
  const sent = (event: string) => socket.sent.filter(m => m.event === event).map(m => m.payload);
  const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
  const press = (name: string | RegExp) => fireEvent.click(button(name));

  it('the lobby tells what the hands are worth and how many cards may be changed', () => {
    open(room('lobby', null), null);
    expect(sent('ft:join')).toEqual([{ roomCode: 'ABCD' }]);
    expect(screen.getByText('Straight flush').parentElement!.textContent).toBe('Straight flush52');
    expect(screen.getByText('With 3 players you may change 4 cards before each round.')).toBeTruthy();
    tell(room('lobby', null, { players: [...PLAYERS, player(-2, 'Bit-Betty')] }), null);
    expect(screen.getByText('With 4 players you may change 3, 3 and 2 cards before the three rounds.')).toBeTruthy();
    press('Deal the cards');
    expect(sent('ft:start')).toHaveLength(1);
  });

  it('chooses the cards to change, and never more than is allowed', () => {
    open(room('swap'));
    expect(screen.getByText('Pair of kings')).toBeTruthy();
    expect(button('Keep all')).toBeTruthy();
    for (const name of ['Nine of spades', 'Five of clubs', 'Two of hearts', 'King of diamonds', 'King of hearts']) press(name);
    expect(screen.getByText('You may change 4 at most in this round')).toBeTruthy();
    press('King of diamonds');
    expect(button('King of diamonds').getAttribute('aria-pressed')).toBe('false');
    press('Change 3');
    expect(sent('ft:swap')).toEqual([{ cards: ['9s', '5c', '2h'] }]);
    // The server has heard it, and the others are still choosing
    tell(room('swap', { ready: [1] }), own(KINGS, ['9s', '5c', '2h']));
    expect(screen.getByText('Waiting for the others to choose')).toBeTruthy();
    expect(button('Change 3').disabled).toBe(true);
  });

  it('the cards that were chosen in one round are not chosen in the next one', () => {
    open(room('swap'));
    press('Nine of spades');
    tell(room('swap', { round: 2 }));
    expect(button('Keep all')).toBeTruthy();
  });

  it('the cards to change can be picked while the others tell their hands', () => {
    // Four players may change 3, 3 and 2 cards
    const seats = { seats: [1, 2, -1, -2], backs: { 1: FIVE, 2: FIVE, [-1]: FIVE, [-2]: FIVE } };
    // The server still remembers the change before
    const before = own(KINGS, []);
    open(room('call', { ...seats, round: 2, turn: 2 }), before);
    for (const name of ['Two of hearts', 'Five of clubs', 'Nine of spades']) press(name);
    expect(screen.getByText('You may change 2 at most in the next round')).toBeTruthy();
    expect(sent('ft:swap')).toEqual([]);
    act(() => vi.advanceTimersByTime(3_000));
    expect(screen.getByText('Aino’s turn. 2 cards picked for the next change')).toBeTruthy();
    // The own turn to tell does not lose them, and neither do the points of the round
    tell(room('call', { ...seats, round: 2, turn: 1 }), before);
    expect(button('Tell: Pair')).toBeTruthy();
    tell(room('score', { ...seats, round: 2, results: [score({ round: 2 })] }), before);
    expect(button('Two of hearts').getAttribute('aria-pressed')).toBe('true');
    tell(room('swap', { ...seats, round: 3 }));
    press('Change 2');
    expect(sent('ft:swap')).toEqual([{ cards: ['2h', '5c'] }]);
  });

  it('the server is told what is picked, also what was picked before the round', () => {
    open(room('call', { round: 1, turn: 2 }), own(KINGS, []));
    press('Two of hearts');
    expect(sent('ft:pick')).toEqual([]);
    tell(room('swap', { round: 2 }));
    expect(sent('ft:pick').at(-1)).toEqual({ cards: ['2h'] });
    press('Five of clubs');
    expect(sent('ft:pick').at(-1)).toEqual({ cards: ['2h', '5c'] });
    press('Two of hearts');
    press('Five of clubs');
    expect(sent('ft:pick').at(-1)).toEqual({ cards: [] });
    // Nothing more after the decision
    tell(room('swap', { round: 2, ready: [1] }), own(KINGS, []));
    const before = sent('ft:pick').length;
    tell(room('swap', { round: 2, ready: [1, 2] }), own(KINGS, []));
    expect(sent('ft:pick')).toHaveLength(before);
  });

  it('nothing is picked for the next deal during the tricks', () => {
    open(room('trick', { round: 3, turn: 2, trick: [] }));
    expect(button('King of hearts').disabled).toBe(true);
    expect(button('King of hearts').getAttribute('aria-pressed')).toBeNull();
  });

  it('the hands and the tricks can be checked without stopping the game', () => {
    open(room('swap'));
    press('Hands and tricks');
    const help = screen.getByRole('region', { name: 'Hands and tricks' });
    expect(within(help).getAllByRole('listitem').slice(0, 8).map(row => row.querySelector('b')!.textContent)).toEqual(['1 point', '2 points', '3 points', '4 points', '5 points', '6 points', '8 points', '52 points']);
    expect(within(help).getByText('Pair').textContent).toBe('Pair, your hand now');
    // The own cards still work beside it
    press('Two of hearts');
    expect(button('Change 1')).toBeTruthy();
    expect(sent('ft:pause')).toEqual([]);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Hands and tricks' })).toBeNull();
    press('Hands and tricks');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: 'Hands and tricks' })).toBeNull();
  });

  it('tells the hand, or hides it', () => {
    open(room('call', { turn: 1, said: { [-1]: { text: 'Pass', pass: true } } }));
    expect(screen.getByText('Pass')).toBeTruthy();
    press('Tell: Pair');
    // A second press before the server has answered does nothing
    press('Stay silent');
    expect(sent('ft:tell')).toEqual([{ aloud: true }]);
    act(() => vi.advanceTimersByTime(1600));
    press('Stay silent');
    expect(sent('ft:tell')).toEqual([{ aloud: true }, { aloud: false }]);
    tell(room('call', { turn: 2, said: { 1: { text: 'Pair', pass: false } } }));
    expect(screen.getByText('You said “Pair”')).toBeTruthy();
    expect(screen.getByText('Aino’s turn. You can already pick cards to change')).toBeTruthy();
  });

  it('there is nothing to choose when the hand is not good enough', () => {
    open(room('call', { turn: 1, told: 2 }));
    expect(screen.getByText('A better hand has been told already')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Stay silent' })).toBeNull();
    tell(room('call', { turn: 1 }), own(['Kh', 'Jd', '9s', '5c', '2h']));
    expect(screen.getByText('You have no hand to tell')).toBeTruthy();
  });

  it('follows the suit in the tricks', () => {
    open(room('trick', { round: 3, turn: 1, trick: [{ by: -1, card: 'Ts' }], played: { 1: [], 2: [], [-1]: ['Ts'] } }));
    expect(screen.getByText('Follow with spades')).toBeTruthy();
    press('King of hearts');
    expect(screen.getByText('You have spades, so you must play one')).toBeTruthy();
    expect(sent('ft:play')).toEqual([]);
    press('Nine of spades');
    expect(sent('ft:play')).toEqual([{ card: '9s' }]);
    // Without the suit any card may be played, and the played cards still belong to the hand
    tell(room('trick', { round: 3, turn: 1, trick: [{ by: -1, card: '3s' }], played: { 1: ['9s'], 2: [], [-1]: ['Ts', '3s'] } }), own(['Kh', 'Kd', '5c', '2h']));
    expect(screen.getByText('You have no spades. Play any card')).toBeTruthy();
    expect(screen.getByText('Pair of kings')).toBeTruthy();
    press('Two of hearts');
    expect(sent('ft:play')).toHaveLength(2);
  });

  it('tells who broke up the winning hand', () => {
    const news: News[] = [{ n: 1, kind: 'swap', by: 2, count: 2, broke: true }, { n: 2, kind: 'swap', by: -1, count: 0, broke: false }];
    open(room('swap', { round: 2 }));
    tell(room('call', { round: 2, turn: -1, swapped: { 1: 0, 2: 2, [-1]: 0 }, news }));
    expect(screen.getByText('I’m breaking it up')).toBeTruthy();
    expect(screen.getByText('2 new')).toBeTruthy();
  });

  it('the points of a round, of the last trick and of the whole deal', () => {
    open(room('score', { results: [score({})] }));
    expect(screen.getByText('Aino wins the round')).toBeTruthy();
    expect(screen.getByText('Pair, 1 point')).toBeTruthy();
    tell(room('score', { results: [score({ winners: [], points: 0, kind: null })] }));
    expect(screen.getByText('Nobody told a hand')).toBeTruthy();
    const trick = score({ what: 'trick', round: 3, winners: [1], points: 5, kind: null });
    tell(room('score', { round: 3, results: [trick] }), own([]));
    expect(screen.getByText('You take the last trick')).toBeTruthy();
    const best = score({ what: 'best', round: 3, winners: [2, 1], points: 1, name: 'Pair of kings' });
    tell(room('best', { round: 3, results: [trick, best], open: { 1: KINGS, 2: ['Ks', 'Kc', '9d', '5h', '2s'] }, played: { 1: KINGS, 2: [], [-1]: [] } }), own([]));
    expect(screen.getByText('You and Aino have the best hand')).toBeTruthy();
    expect(screen.getByText('Pair of kings, 1 point each')).toBeTruthy();
    expect(screen.getByText('This deal: You 6, Aino 1')).toBeTruthy();
  });

  it('a victory can be shared', () => {
    open(room('best', { deal: 9 }));
    tell(room('over', { deal: 9, scores: { 1: 54, 2: 54, [-1]: 20 } }));
    expect(screen.getByRole('heading', { name: 'You and Aino win' })).toBeTruthy();
    expect(screen.getByText('9 deals to 52 points, and a shared victory')).toBeTruthy();
    press('Deal again');
    expect(sent('ft:start')).toHaveLength(1);
  });

  it('a straight flush wins, whatever the points are', () => {
    open(room('best', {}));
    tell(room('over', { scores: { 1: 55, 2: 60, [-1]: 20 }, results: [score({ what: 'straight flush', winners: [1], points: 52, kind: 8 })] }));
    expect(screen.getByRole('heading', { name: 'You win!' })).toBeTruthy();
    expect(screen.getByText('A straight flush wins the whole game at once')).toBeTruthy();
  });

  it('a player who is too slow is helped until they are back', () => {
    open(room('trick', { round: 3, turn: 1, helped: [1] }));
    expect(screen.getByText('The game plays for you')).toBeTruthy();
    press('I’m here');
    expect(sent('ft:back')).toHaveLength(1);
  });

  it('the last seconds are counted, and the guide opens only once', () => {
    localStorage.clear();
    open(room('lobby', null), null);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'How to play' })).getByRole('button', { name: 'Skip' }));
    expect(localStorage.getItem('bowl-fifty-two-guide')).toBe('seen');
    tell(room('swap', { clock: { totalMs: 30_000, remainingMs: 6_000 } }));
    act(() => vi.advanceTimersByTime(2_100));
    expect(screen.getByText(/^Tap the cards you want to change, 4 at most/).textContent).toMatch(/4$/);
  });
});
