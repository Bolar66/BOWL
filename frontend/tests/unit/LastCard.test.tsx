import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DECK, faceOf, type LastCardView, type News } from '../../../shared/lastCard';
import LastCard from '../../src/pages/LastCard';
import { FakeSocket } from './fakeSocket';

const made = vi.hoisted(() => ({ socket: null as unknown, auth: { token: 't', user: { id: 1, username: 'Ville' }, logout: () => {} }, broken: false }));
vi.mock('socket.io-client', () => ({ io: () => made.socket }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => made.auth }));
// jsdom has no graphics, so the kitchen only remembers what it was asked to show
const stage = vi.hoisted(() => ({ show: vi.fn(), setTurn: vi.fn(), setActive: vi.fn(), sitDown: vi.fn(), dispose: vi.fn() }));
vi.mock('../../src/cards/kitchenStage', () => ({
  createKitchenStage: () => { if (made.broken) throw new Error('no graphics'); return stage; },
  buildLastCard: (table: object) => table,
  moodOf: () => ({ colour: 'jade', direction: 1, thrills: 0, turns: 0 }),
}));

class Observer {
  constructor(private tell: (entries: { contentRect: { width: number; height: number } }[]) => void) {}
  observe() { this.tell([{ contentRect: { width: 390, height: 760 } }]); }
  disconnect() {}
  unobserve() {}
}

// A card by its name, e.g. 'jade 7' or '+4'
const card = (name: string, copy = 0) => {
  const [colour, sign] = name.includes(' ') ? name.split(' ') : [null, name];
  return DECK.map((_, i) => i).filter(i => faceOf(i).colour === colour && faceOf(i).sign === sign)[copy]!;
};
const player = (userId: number, username: string) => ({ userId, username, isBot: userId < 0, connected: true });
const PLAYERS = [player(1, 'Ville'), player(2, 'Aino'), player(-1, 'Robo-Ron')];
const HAND = [card('jade 2'), card('tomato 7'), card('violet 5'), card('wild')];
const VIEW: LastCardView = {
  seats: [1, 2, -1], cards: { 1: 4, 2: 5, [-1]: 3 }, bowl: [card('jade 7')], colour: 'jade', direction: 1, turn: 1, stack: 0, doubted: null, said: [], forgot: null,
  pile: 70, news: [], round: 1, scores: { 1: 0, 2: 40, [-1]: 12 }, won: {}, result: null, helped: [], clock: { totalMs: 20_000, remainingMs: 18_000 },
};
const room = (phase: string, game: Partial<LastCardView> | null = {}, more: object = {}) => ({
  roomCode: 'ABCD', hostId: 1, solo: false, phase, settings: { target: 0, stacking: false }, players: PLAYERS, wins: {}, game: game && { ...VIEW, ...game }, paused: null, ...more,
});
const own = (hand = HAND, more: object = {}) => ({ hand, drawn: null, said: false, ...more });

describe('the page of Last Card', () => {
  let socket: FakeSocket;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('ResizeObserver', Observer);
    localStorage.setItem('bowl-last-card-guide', 'seen');
    made.broken = false;
    socket = new FakeSocket();
    made.socket = socket;
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

  function open(state: object, mine: object | null = own()) {
    render(<MemoryRouter initialEntries={['/last-card/abcd']}><Routes><Route path="/last-card/:roomCode" element={<LastCard />} /></Routes></MemoryRouter>);
    socket.receive('connect');
    socket.receive('lc:state', { ...state, mine, chat: [] });
  }
  // What the server tells after something has happened
  const tell = (state: object, mine: object | null = own()) => socket.receive('lc:room', { ...state, mine });
  const sent = (event: string) => socket.sent.filter(m => m.event === event).map(m => m.payload);
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

  it('the host chooses the length and the house rules, and deals the cards', () => {
    open(room('lobby', null), null);
    expect(sent('lc:join')).toEqual([{ roomCode: 'ABCD' }]);
    fireEvent.click(screen.getByRole('radio', { name: 'Classic, rounds until somebody has 200 points' }));
    fireEvent.click(screen.getByRole('switch', { name: /Stack the draw cards/ }));
    fireEvent.click(screen.getByRole('switch', { name: /Throw several at once/ }));
    fireEvent.click(screen.getByRole('switch', { name: /Draw until one fits/ }));
    expect(sent('lc:settings')).toEqual([{ settings: { target: 200 } }, { settings: { stacking: true } }, { settings: { together: true } }, { settings: { untilFits: true } }]);
    press('Deal the cards');
    expect(sent('lc:start')).toHaveLength(1);
  });

  it('one player cannot start alone, and a guest waits for the host', () => {
    open(room('lobby', null, { players: PLAYERS.slice(0, 1) }), null);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add a bot or invite a friend' }).disabled).toBe(true);
    tell(room('lobby', null, { hostId: 2 }), null);
    expect(screen.getByText(/Waiting for Aino to deal the cards/)).toBeTruthy();
    expect(screen.getAllByRole<HTMLInputElement>('switch').map(s => s.disabled)).toEqual([true, true, true]);
  });

  it('throws a card that fits, and tells why another one does not', () => {
    open(room('play'));
    expect(within(screen.getByRole('list', { name: 'Your cards' })).getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['Red 7', 'Green 2', 'Purple 5', 'Wild']);
    press('Purple 5');
    expect(screen.getByText('Not that one. It must be green or a 7')).toBeTruthy();
    expect(sent('lc:throw')).toEqual([]);
    press('Red 7');
    // A second press before the server has answered does nothing
    press('Green 2');
    expect(sent('lc:throw')).toEqual([{ card: card('tomato 7'), colour: undefined }]);
    // The answer was lost: the cards can be pressed again
    act(() => vi.advanceTimersByTime(1600));
    press('Green 2');
    expect(sent('lc:throw')).toHaveLength(2);
  });

  it('a wild card asks for the colour first', () => {
    open(room('play'));
    press('Wild');
    const choice = screen.getByRole('dialog', { name: 'Choose a colour' });
    expect(sent('lc:throw')).toEqual([]);
    fireEvent.click(within(choice).getByRole('button', { name: 'Not this card' }));
    expect(screen.queryByRole('dialog', { name: 'Choose a colour' })).toBeNull();
    press('Wild');
    press('Purple');
    expect(sent('lc:throw')).toEqual([{ card: card('wild'), colour: 'violet' }]);
  });

  it('several cards with the same number are picked first, and thrown in that order', () => {
    const together = { settings: { target: 0, stacking: false, together: true } };
    const hand = [card('tomato 7'), card('violet 7'), card('jade 2'), card('jade 3'), card('wild'), card('wild', 1)];
    open(room('play', { bowl: [card('tomato 9')], colour: 'tomato' }, together), own(hand));
    // The first one must fit
    press('Purple 7');
    expect(screen.getByText('Not that one. It must be red or a 9')).toBeTruthy();
    press('Red 7');
    expect(sent('lc:throw')).toEqual([]);
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByText('Add more 7s, or throw')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Draw' })).toBeNull();
    press('Purple 7');
    expect(screen.getByText('Purple goes on top')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Purple 7' }).dataset.nth).toBe('2');
    // Without the first one nothing is picked, as the other does not fit alone
    press('Red 7');
    expect(screen.getByRole('button', { name: 'Draw' })).toBeTruthy();
    press('Red 7');
    press('Purple 7');
    press('Throw 2');
    expect(sent('lc:throw')).toEqual([{ card: card('tomato 7'), colour: undefined, more: [card('violet 7')] }]);
  });

  it('two wild cards at once ask for the colour once', () => {
    open(room('play', {}, { settings: { target: 0, stacking: false, together: true } }), own([card('wild'), card('wild', 1), card('jade 2'), card('violet 5')]));
    const [first, second] = screen.getAllByRole('button', { name: 'Wild' });
    fireEvent.click(first!);
    fireEvent.click(second!);
    press('Throw 2');
    press('Purple');
    expect(sent('lc:throw')).toEqual([{ card: card('wild'), colour: 'violet', more: [card('wild', 1)] }]);
    // A card without a pair goes at once
    act(() => vi.advanceTimersByTime(1600));
    press('Green 2');
    expect(sent('lc:throw')).toHaveLength(2);
  });

  it('the picked cards are forgotten when the table changes, and the last card can be called before throwing several', () => {
    const together = { settings: { target: 0, stacking: false, together: true } };
    const hand = [card('jade 2'), card('tomato 2'), card('violet 5')];
    open(room('play', {}, together), own(hand));
    expect(screen.getByRole('button', { name: 'Last card!' })).toBeTruthy();
    press('Green 2');
    expect(screen.getByRole('button', { name: 'Throw 1' })).toBeTruthy();
    tell(room('play', { turn: 2 }, together), own([...hand, card('honey 1')]));
    tell(room('play', { bowl: [card('jade 9')] }, together), own([...hand, card('honey 1')]));
    expect(screen.queryByRole('button', { name: /^Throw/ })).toBeNull();
  });

  it('a player who draws until a card fits is told so', () => {
    open(room('play', { turn: 2 }, { settings: { target: 0, stacking: false, untilFits: true } }), own([card('honey 1')]));
    const news: News[] = [{ n: 5, kind: 'draw', by: 2, count: 4, why: 'turn' }];
    tell(room('play', { news }, { settings: { target: 0, stacking: false, untilFits: true } }), own([card('honey 1')]));
    expect(screen.getByText('Takes 4')).toBeTruthy();
    expect(screen.getByText('Nothing fits. Draw until a card does')).toBeTruthy();
  });

  it('draws when nothing fits, and may then throw or pass', () => {
    open(room('play', { bowl: [card('honey 9')], colour: 'honey' }), own([card('jade 2'), card('violet 5')]));
    expect(screen.getByText('Nothing fits. Draw a card')).toBeTruthy();
    press('Draw');
    tell(room('play', { bowl: [card('honey 9')], colour: 'honey', news: [{ n: 1, kind: 'draw', by: 1, count: 1, why: 'turn' }] }), own([card('jade 2'), card('violet 5'), card('honey 1')], { drawn: card('honey 1') }));
    expect(screen.getByText(/It fits! Throw it, or pass/)).toBeTruthy();
    press('Pass');
    expect(sent('lc:draw')).toHaveLength(1);
    expect(sent('lc:keep')).toHaveLength(1);
  });

  it('a +4 can be doubted or taken', () => {
    const news: News[] = [{ n: 4, kind: 'throw', by: -1, card: card('+4'), colour: 'violet' }];
    open(room('play', { turn: -1 }));
    tell(room('play', { bowl: [card('jade 7'), card('+4')], colour: 'violet', stack: 4, doubted: -1, news }));
    expect(screen.getByText('Doubt it or take 4')).toBeTruthy();
    expect(screen.getByText('Purple!')).toBeTruthy();
    press('Doubt it');
    expect(sent('lc:doubt')).toHaveLength(1);
    // It was a bluff, and the turn goes on
    tell(room('play', { bowl: [card('jade 7'), card('+4')], colour: 'violet', news: [...news, { n: 5, kind: 'doubt', by: 1, of: -1, right: true }, { n: 6, kind: 'draw', by: -1, count: 4, why: 'bluff' }] }));
    expect(screen.getByText('It was a bluff! Takes 4')).toBeTruthy();
    expect(screen.getByText('Throw a card that fits')).toBeTruthy();
  });

  it('calls the last card, and catches the one who forgot', () => {
    open(room('play', { cards: { 1: 2, 2: 5, [-1]: 3 } }), own([card('jade 2'), card('violet 5')]));
    press('Last card!');
    expect(sent('lc:say')).toHaveLength(1);
    tell(room('play', { turn: 2, forgot: -1, cards: { 1: 1, 2: 5, [-1]: 1 } }), own([card('violet 5')], { said: true }));
    expect(screen.queryByRole('button', { name: 'Last card!' })).toBeNull();
    press('Robo-Ron forgot!');
    expect(sent('lc:catch')).toHaveLength(1);
  });

  it('a message about somebody who left does not take the own cards away', () => {
    open(room('play'));
    socket.receive('lc:room', room('play', {}, { players: [PLAYERS[0], { ...PLAYERS[1], connected: false }, PLAYERS[2]] }));
    expect(within(screen.getByRole('list', { name: 'Your cards' })).getAllByRole('button')).toHaveLength(4);
    expect(screen.getByText('Away')).toBeTruthy();
  });

  it('a player who is too slow is helped until they are back', () => {
    open(room('play', { helped: [1] }));
    expect(screen.getByText('The game plays for you')).toBeTruthy();
    press('I’m here');
    expect(sent('lc:back')).toHaveLength(1);
  });

  it('the end of a round and of the game', () => {
    const result = { winner: 2, hands: { 1: HAND, 2: [], [-1]: [card('honey 3')] }, points: 67 };
    open(room('play', { turn: 2 }, { settings: { target: 200, stacking: false } }));
    tell(room('round', { turn: null, colour: 'jade', result, scores: { 1: 0, 2: 107, [-1]: 12 }, won: { 2: 1 } }, { settings: { target: 200, stacking: false } }));
    expect(screen.getByText('Aino wins the round')).toBeTruthy();
    expect(screen.getByText('67 points from the cards left in the others’ hands')).toBeTruthy();
    tell(room('round', { turn: null, round: 2, result: { ...result, points: 1 }, scores: { 1: 0, 2: 108, [-1]: 12 }, won: { 2: 2 } }, { settings: { target: 200, stacking: false } }));
    expect(screen.getByText('1 point from the cards left in the others’ hands')).toBeTruthy();
    tell(room('over', { turn: null, result, round: 3, scores: { 1: 30, 2: 207, [-1]: 12 }, won: { 1: 1, 2: 2 } }, { settings: { target: 200, stacking: false }, wins: { 2: 1 } }));
    expect(screen.getByRole('heading', { name: 'Aino wins' })).toBeTruthy();
    expect(screen.getByText('3 rounds, the first to 200 points')).toBeTruthy();
    press('Deal again');
    expect(sent('lc:start')).toHaveLength(1);
    press('Back to the lobby');
    expect(sent('lc:toLobby')).toHaveLength(1);
  });

  it('the last seconds of the own turn are counted', () => {
    open(room('play', { clock: { totalMs: 20_000, remainingMs: 6_000 } }));
    act(() => vi.advanceTimersByTime(2_100));
    expect(screen.getByText('Throw a card that fits').textContent).toMatch(/4$/);
  });

  it('tells when the kitchen cannot be shown', async () => {
    vi.useRealTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    made.broken = true;
    open(room('lobby', null), null);
    expect(await screen.findByRole('heading', { name: 'The table can’t be shown' })).toBeTruthy();
    vi.useFakeTimers();
  });

  it('the guide opens by itself only once', () => {
    localStorage.clear();
    open(room('lobby', null), null);
    const guide = screen.getByRole('dialog', { name: 'How to play' });
    expect(within(guide).getByRole('heading', { name: 'Get rid of your cards' })).toBeTruthy();
    fireEvent.click(within(guide).getByRole('button', { name: 'Skip' }));
    expect(localStorage.getItem('bowl-last-card-guide')).toBe('seen');
  });
});
