import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import InviteToGameSheet from '../../src/components/InviteToGameSheet';
import { useInviteOnArrival, withInvite } from '../../src/hooks/useInviteOnArrival';

const api = vi.hoisted(() => ({ createGame: vi.fn(), createFlagRoom: vi.fn(), createTriviaRoom: vi.fn(), inviteFriend: vi.fn() }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ token: 'token', logout: vi.fn() }) }));
vi.mock('../../src/api/games', () => ({ AuthError: class extends Error {}, createGame: api.createGame }));
vi.mock('../../src/api/flags', () => ({ createFlagRoom: api.createFlagRoom }));
vi.mock('../../src/api/trivia', () => ({ createTriviaRoom: api.createTriviaRoom }));
vi.mock('../../src/api/friends', () => ({ inviteFriend: api.inviteFriend }));

beforeEach(() => {
  api.createGame.mockReset().mockResolvedValue({ room_code: 'AAAA' });
  api.createFlagRoom.mockReset().mockResolvedValue('BBBB');
  api.createTriviaRoom.mockReset().mockResolvedValue('CCCC');
  api.inviteFriend.mockReset().mockResolvedValue({ ok: true });
});

const Place = () => { const { pathname, state } = useLocation(); return <output>{pathname} {JSON.stringify(state)}</output>; };
const openSheet = (onClose = vi.fn()) => {
  render(
    <MemoryRouter initialEntries={['/friends']}>
      <Place />
      <InviteToGameSheet friend={{ id: 5, username: 'Aino' }} onClose={onClose} />
    </MemoryRouter>,
  );
  return onClose;
};
const place = () => screen.getByRole('status').textContent;
const press = async (name: RegExp) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };

describe('inviting a friend to a game', () => {
  it.each([
    [/Rock Paper Scissors/, '/room/AAAA'], [/Flag Quiz/, '/flag-quiz/BBBB'], [/Brain Bowl/, '/trivia/CCCC'],
  ])('%s opens a room of that game and takes the friend along', async (game, address) => {
    openSheet();
    await press(game);
    expect(place()).toBe(`${address} {"inviteFriendId":5}`);
    expect(api.createGame.mock.calls.length + api.createFlagRoom.mock.calls.length + api.createTriviaRoom.mock.calls.length).toBe(1);
  });

  it('a room for friends is asked for, not a solo game', async () => {
    openSheet();
    await press(/Flag Quiz/);
    expect(api.createFlagRoom).toHaveBeenCalledWith('token', { solo: false });
  });

  it('while a room is being opened nothing else can be pressed, and a failure can be tried again', async () => {
    let fail: (error: Error) => void = () => {};
    api.createTriviaRoom.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
    const onClose = openSheet();
    await press(/Brain Bowl/);
    expect(screen.getByRole('button', { name: /Brain Bowl/ }).textContent).toContain('Opening a room…');
    for (const button of screen.getAllByRole<HTMLButtonElement>('button')) expect(button.disabled).toBe(true);
    await act(async () => { fail(new Error('Too many rooms')); });
    expect(screen.getByRole('alert').textContent).toBe('Too many rooms');
    expect(place()).toBe('/friends null');
    await press(/Brain Bowl/);
    expect(place()).toContain('/trivia/CCCC');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('the invite is sent once, when you are in the room yourself', async () => {
    const Room = ({ here }: { here: boolean }) => { useInviteOnArrival('CCCC', here); return <Place />; };
    const page = (here: boolean) => (
      <MemoryRouter initialEntries={[{ pathname: '/trivia/CCCC', ...withInvite(5) }]}>
        <Routes><Route path="/trivia/:roomCode" element={<Room here={here} />} /></Routes>
      </MemoryRouter>
    );
    const { rerender } = render(page(false));
    expect(api.inviteFriend).not.toHaveBeenCalled();
    await act(async () => { rerender(page(true)); });
    await act(async () => { rerender(page(true)); });
    expect(api.inviteFriend).toHaveBeenCalledExactlyOnceWith('token', 5, 'CCCC');
    expect(place()).toBe('/trivia/CCCC null');
  });
});
