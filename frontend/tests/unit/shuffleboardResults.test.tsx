import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import type { ShuffleboardResult } from '../../../shared/shuffleboard';
import ShuffleboardRoom from '../../src/pages/ShuffleboardRoom';
import { FakeSocket } from './fakeSocket';

const made = vi.hoisted(() => ({ socket: null as unknown, auth: { token: 't', user: { id: 1, username: 'Ville' }, logout: () => {} } }));
vi.mock('socket.io-client', () => ({ io: () => made.socket }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => made.auth }));
vi.mock('../../src/hooks/useInviteOnArrival', () => ({ useInviteOnArrival: () => {} }));
vi.mock('../../src/hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('../../src/components/RoomInvite', () => ({ default: () => null }));
// The table without its picture: a game that has already ended is celebrated at once
vi.mock('../../src/table/stage', () => ({
  createStage: (_parts: unknown, _hud: unknown, listener: { finished: (over: ShuffleboardResult) => void }) => ({
    begin: (_state: unknown, _people: unknown, _target: number, { over }: { over?: ShuffleboardResult | null }) => { if (over) listener.finished(over); },
    clear() {}, setActive() {}, letGo() {}, dispose() {},
  }),
}));

const state = () => ({
  roomCode: 'ABCD', hostId: 1, solo: false, phase: 'over', settings: { target: 7, level: 'fair' }, teams: [1, 2], paused: null, chat: [], turn: null,
  players: [{ userId: 1, username: 'Ville', connected: true }, { userId: 2, username: 'Aino', connected: true }],
  table: { index: 24, round: 3, first: 0, team: 0, stones: [], score: [9, 2] },
  over: { winner: 0, score: [9, 2], rounds: 3, tally: [{ best: 5, knocked: 2, hangers: 1 }, { best: 2, knocked: 0, hangers: 0 }] },
});

it('shows the results, and keeps them when the connection comes back', async () => {
  window.matchMedia = (() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as never;
  const socket = new FakeSocket();
  made.socket = socket;
  render(<MemoryRouter initialEntries={['/shuffleboard/ABCD']}><Routes><Route path="/shuffleboard/:roomCode" element={<ShuffleboardRoom />} /></Routes></MemoryRouter>);
  socket.receive('connect');
  socket.receive('sb:state', state());
  await act(async () => { await vi.dynamicImportSettled(); });
  expect(await screen.findByRole('heading', { name: 'You win!' })).toBeTruthy();
  expect(screen.getByText('9–2 in 3 rounds')).toBeTruthy();

  socket.receive('disconnect');
  socket.receive('connect');
  socket.receive('sb:state', state());
  expect(screen.getByRole('heading', { name: 'You win!' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Play again' })).toBeTruthy();

  // Without the friend there is nobody to play with
  const alone = state();
  socket.receive('sb:room', { ...alone, players: alone.players.slice(0, 1) });
  expect(screen.queryByRole('button', { name: 'Play again' })).toBeNull();
  expect(screen.getByText('Your friend has left the room')).toBeTruthy();
});
