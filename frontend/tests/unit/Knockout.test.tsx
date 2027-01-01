import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KnockoutView } from '../../../shared/knockout';
import Knockout from '../../src/pages/Knockout';
import { FakeSocket } from './fakeSocket';

const made = vi.hoisted(() => ({ socket: null as unknown, auth: { token: 't', user: { id: 1, username: 'Ville' }, logout: () => {} } }));
vi.mock('socket.io-client', () => ({ io: () => made.socket }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => made.auth }));

// jsdom has no layout, so the bracket is measured here
class Observer {
  constructor(private tell: (entries: { contentRect: { width: number; height: number } }[]) => void) {}
  observe() { this.tell([{ contentRect: { width: 358, height: 420 } }]); }
  disconnect() {}
  unobserve() {}
}

const player = (userId: number, username: string) => ({ userId, username, isBot: userId < 0, connected: true });
const PLAYERS = [player(1, 'Ville'), player(2, 'Aino'), player(3, 'Matti'), player(4, 'Kaisa')];
// Ville meets Aino, and Matti meets Kaisa
const VIEW: KnockoutView = {
  bracket: [null, null, null, null, 1, 2, 3, 4], results: {}, match: 2, score: [0, 0], round: 0, picked: [false, false], shown: null,
  guessed: [], guesses: null, tally: {}, clock: { totalMs: 12_000, remainingMs: 9000 },
};
const room = (phase: string, cup: Partial<KnockoutView> = {}, more: object = {}) => ({
  roomCode: 'ABCD', hostId: 1, phase, settings: { mode: 'classic', wins: 2 }, players: PLAYERS, cups: {}, cup: { ...VIEW, ...cup }, paused: null, ...more,
});
const EMPTY = { bracket: [], match: null, clock: null };

describe('the page of a knockout cup', () => {
  let socket: FakeSocket;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('ResizeObserver', Observer);
    socket = new FakeSocket();
    made.socket = socket;
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  function open(state: object, mine: { guess: 0 | 1 | null; pick: string | null } = { guess: null, pick: null }) {
    render(<MemoryRouter initialEntries={['/knockout/abcd']}><Routes><Route path="/knockout/:roomCode" element={<Knockout />} /></Routes></MemoryRouter>);
    socket.receive('connect');
    socket.receive('ko:state', { ...state, mine, chat: [] });
  }
  const sent = (event: string) => socket.sent.filter(m => m.event === event).map(m => m.payload);

  it('the host starts when there are three players', () => {
    open(room('lobby', EMPTY, { players: PLAYERS.slice(0, 2) }));
    expect(sent('ko:join')).toEqual([{ roomCode: 'ABCD' }]);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '1 more player needed' }).disabled).toBe(true);
    socket.receive('ko:room', room('lobby', EMPTY));
    fireEvent.click(screen.getByRole('radio', { name: 'Long, first to 3' }));
    expect(sent('ko:settings')).toEqual([{ settings: { wins: 3 } }]);
    fireEvent.click(screen.getByRole('button', { name: 'Draw the bracket' }));
    expect(sent('ko:start')).toHaveLength(1);
  });

  it('a watcher guesses, may change the guess, and sees whether it was right', () => {
    open(room('break', { match: 3 }));
    expect(screen.getByText('Who goes through? 9 s')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Matti/ }));
    fireEvent.keyDown(document.body, { key: '2' });
    expect(sent('ko:guess')).toEqual([{ match: 3, side: 0 }, { match: 3, side: 1 }]);
    expect(screen.getByText(/You say Kaisa\. The match starts in/)).toBeTruthy();
    socket.receive('ko:room', room('pick', { match: 3, round: 1, guesses: { 1: 1, 2: 0 } }));
    expect(screen.getByRole('img', { name: '1 for Kaisa' })).toBeTruthy();
    // A watcher has no hands to pick, but can cheer
    expect(screen.queryByRole('button', { name: /Rock/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send 🔥' }));
    expect(sent('chat:send')).toEqual([{ emote: '🔥' }]);
    socket.receive('ko:room', room('shown', { match: 3, round: 1, score: [0, 2], guesses: { 1: 1, 2: 0 }, shown: { hands: ['rock', 'paper'], winner: 1, through: 'win' }, clock: null }));
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByText('You guessed right!')).toBeTruthy();
    expect(screen.getByText('Goes through')).toBeTruthy();
  });

  it('a player picks once a round, and a pick that was lost on the way is sent again', () => {
    open(room('break'));
    expect(screen.getByText('You’re up!')).toBeTruthy();
    expect(screen.getByText('Against Aino, first to 2')).toBeTruthy();
    socket.receive('ko:room', room('pick', { round: 1 }));
    fireEvent.click(screen.getByRole('button', { name: /Rock/ }));
    fireEvent.click(screen.getByRole('button', { name: /Paper/ }));
    const pick = { match: 2, round: 1, symbol: 'rock' };
    expect(sent('ko:pick')).toEqual([pick]);
    expect(screen.getByText('Locked in')).toBeTruthy();
    socket.receive('disconnect');
    expect(screen.getByText('Connection lost. Reconnecting…')).toBeTruthy();
    socket.receive('connect');
    socket.receive('ko:state', { ...room('pick', { round: 1 }), mine: { guess: null, pick: null }, chat: [] });
    expect(sent('ko:pick')).toEqual([pick, pick]);
    // The next round starts without a pick
    socket.receive('ko:room', room('pick', { round: 2 }));
    expect(screen.getByText('Pick a hand before time runs out')).toBeTruthy();
  });

  it('a game that the server stopped for an update is no pause: nobody has to do anything about it', () => {
    const stopped = (byRestart: boolean) => ({ ...room('pick', { round: 1 }), paused: { byName: '', byRestart, ready: [], total: 2, goOnInMs: null } });
    open(stopped(true));
    expect(screen.getByText('BOWL is being updated')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Game paused' })).toBeNull();
    socket.receive('ko:room', stopped(false));
    expect(screen.queryByText('BOWL is being updated')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Game paused' })).toBeTruthy();
  });

  it('a walkover and lots are explained', () => {
    open(room('shown', { score: [0, 0], shown: { hands: [null, null], winner: 0, through: 'walkover' }, clock: null }));
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByText('You’re through!')).toBeTruthy();
    expect(screen.getByText('Aino isn’t here')).toBeTruthy();
    socket.receive('ko:room', room('break', { match: 3 }));
    socket.receive('ko:room', room('shown', { match: 3, shown: { hands: [null, null], winner: 1, through: 'lots' }, clock: null }));
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByText('Neither picked, so lots were drawn')).toBeTruthy();
  });

  it('the end names the winner and the best guessers, and tells the bracket in words', () => {
    const win = { score: [2, 1] as [number, number], by: 'win' as const };
    open(room('over', {
      bracket: [null, 1, 1, 3, 1, 2, 3, 4], results: { 2: win, 3: { score: [0, 0], by: 'walkover' }, 1: win }, match: null, clock: null,
      tally: { 1: { right: 1, of: 1 }, 2: { right: 1, of: 1 }, 4: { right: 0, of: 1 } },
    }));
    expect(screen.getByRole('heading', { name: 'You won the cup!' })).toBeTruthy();
    expect(screen.getByText('You and Aino guessed best: 1 of 1 right')).toBeTruthy();
    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual(['you beat Aino 2–1', 'Matti beat Kaisa', 'you beat Matti 2–1']);
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(sent('ko:start')).toHaveLength(1);
  });

  it('a room that cannot be joined tells why', () => {
    render(<MemoryRouter initialEntries={['/knockout/abcd']}><Routes><Route path="/knockout/:roomCode" element={<Knockout />} /></Routes></MemoryRouter>);
    socket.receive('ko:joinRejected', { message: 'The room is full' });
    expect(screen.getByText('The room is full')).toBeTruthy();
  });
});
