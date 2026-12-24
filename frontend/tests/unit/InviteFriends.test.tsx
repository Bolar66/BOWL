import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RoomInvite from '../../src/components/RoomInvite';
import { withInvite } from '../../src/hooks/useInviteOnArrival';

const api = vi.hoisted(() => ({ getFriends: vi.fn(), inviteFriend: vi.fn() }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ token: 'token', user: { id: 1 } }) }));
vi.mock('../../src/api/friends', () => api);

const LINK = `${window.location.origin}/room/ABCD`;
const writeText = vi.fn();
const friend = { id: 5, username: 'Aino', avatarEmoji: null, avatarColor: null, avatarImage: null, presence: 'online' };
const invitePart = (memberIds = [1], state = {}) => (
  <MemoryRouter initialEntries={[{ pathname: '/room/ABCD', ...state }]}>
    <RoomInvite roomCode="ABCD" path="/room/ABCD" message="Come and play!" memberIds={memberIds} />
  </MemoryRouter>
);
const openSheet = async () => {
  render(invitePart());
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Invite a friend' })); });
  return within(screen.getByRole('dialog', { name: 'Invite friends' }));
};

beforeEach(() => {
  api.getFriends.mockReset().mockResolvedValue({ friends: [], incoming: [], outgoing: [] });
  api.inviteFriend.mockReset().mockResolvedValue({ ok: true, reached: 'app' });
  writeText.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('inviting from a room', () => {
  it('a player without friends in the app sends the link and stays in the room', async () => {
    const sheet = await openSheet();
    expect(sheet.queryByRole('link')).toBeNull();
    await act(async () => { fireEvent.click(sheet.getByRole('button', { name: 'Share link' })); });
    expect(writeText).toHaveBeenCalledWith(LINK);
    expect(sheet.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('the link is shown if the browser does not let the app copy it', async () => {
    writeText.mockRejectedValue(new Error('not allowed'));
    const sheet = await openSheet();
    await act(async () => { fireEvent.click(sheet.getByRole('button', { name: 'Share link' })); });
    expect(sheet.getByText(LINK)).toBeInTheDocument();
  });

  it('a friend in the app is invited with one press', async () => {
    api.getFriends.mockResolvedValue({ friends: [friend], incoming: [], outgoing: [] });
    const sheet = await openSheet();
    expect(sheet.queryByRole('button', { name: 'Share link' })).toBeNull();
    await act(async () => { fireEvent.click(sheet.getByRole('button', { name: 'Invite' })); });
    expect(api.inviteFriend).toHaveBeenCalledWith('token', 5, 'ABCD');
    expect(sheet.getByText('Invited')).toBeInTheDocument();
  });

  it('tells where the invite went, and offers the link when it reached nobody', async () => {
    const away = { ...friend, presence: 'offline' };
    api.getFriends.mockResolvedValue({ friends: [away, { ...away, id: 6, username: 'Otso' }], incoming: [], outgoing: [] });
    const sheet = await openSheet();
    api.inviteFriend.mockResolvedValueOnce({ ok: true, reached: 'nowhere' });
    await act(async () => { fireEvent.click(sheet.getAllByRole('button', { name: 'Invite' })[0]!); });
    expect(sheet.getByRole('status').textContent).toContain('Aino doesn’t have BOWL open or notifications on');
    expect(sheet.getByText('Not reached')).toBeInTheDocument();
    await act(async () => { fireEvent.click(sheet.getByRole('button', { name: 'Share link' })); });
    expect(writeText).toHaveBeenCalledWith(LINK);
    api.inviteFriend.mockResolvedValueOnce({ ok: true, reached: 'phone' });
    await act(async () => { fireEvent.click(sheet.getByRole('button', { name: 'Invite' })); });
    expect(sheet.getByText('Sent to phone')).toBeInTheDocument();
    expect(sheet.queryByRole('status')).toBeNull();
  });

  it('a friend who came along from the friend list is invited once, when you are in the room, and you hear if it did not reach them', async () => {
    api.getFriends.mockResolvedValue({ friends: [{ ...friend, presence: 'offline' }], incoming: [], outgoing: [] });
    api.inviteFriend.mockResolvedValue({ ok: true, reached: 'nowhere' });
    const { rerender } = render(invitePart([], withInvite(5)));
    expect(api.inviteFriend).not.toHaveBeenCalled();
    await act(async () => { rerender(invitePart([1], withInvite(5))); });
    await act(async () => { rerender(invitePart([1], withInvite(5))); });
    expect(api.inviteFriend).toHaveBeenCalledExactlyOnceWith('token', 5, 'ABCD');
    expect(within(screen.getByRole('dialog', { name: 'Invite friends' })).getByRole('status').textContent).toContain('Send them the link instead');
  });

  it('a friend who did not notice the invite can be invited again a moment later', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    api.getFriends.mockResolvedValue({ friends: [friend], incoming: [], outgoing: [] });
    const sheet = await openSheet();
    api.inviteFriend.mockRejectedValueOnce(new Error('The server isn’t answering'));
    await act(async () => { fireEvent.click(sheet.getByRole('button', { name: 'Invite' })); });
    expect(sheet.getByText('The server isn’t answering')).toBeInTheDocument();
    await act(async () => { fireEvent.click(sheet.getByRole('button', { name: 'Invite' })); });
    expect(sheet.queryByText('The server isn’t answering')).toBeNull();
    const openAgain = async () => {
      fireEvent.click(sheet.getByRole('button', { name: 'Close' }));
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Invite a friend' })); });
      return within(screen.getAllByRole('dialog', { name: 'Invite friends' }).at(-1)!);
    };
    expect((await openAgain()).getByText('Invited')).toBeInTheDocument();
    vi.setSystemTime(Date.now() + 21_000);
    expect((await openAgain()).getByRole('button', { name: 'Invite' })).toBeInTheDocument();
  });
});
