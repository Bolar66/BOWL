import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK, readLook, writeLook, type Look } from '../../../shared/puppet';
import type { Profile } from '../../src/api/profile';
import PuppetEditor from '../../src/pages/PuppetEditor';

const api = vi.hoisted(() => ({ getMyProfile: vi.fn(), updateMyProfile: vi.fn() }));
vi.mock('../../src/api/profile', () => api);
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ token: 't', setAuth: () => {}, logout: () => {} }) }));
const workshop = vi.hoisted(() => ({
  show: vi.fn(), turn: vi.fn(), resize: vi.fn(), dispose: vi.fn(), small: () => document.createElement('canvas'), picture: () => 'data:image/jpeg;base64,PUPPET',
}));
vi.mock('../../src/puppet/workshop', () => ({ PICTURE_SIZE: 256, createWorkshop: () => workshop }));

const profile = (changes: Partial<Profile> = {}) => ({
  id: 7, username: 'Aino', isGuest: false, avatarEmoji: null, avatarColor: null, avatarImage: null, puppet: null, email: null, pendingEmail: null,
  friendCode: null, bio: null, bannerImage: null, createdAt: '2026-12-01', ...changes,
});
// How wide the present profile picture is
let width = 0;

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.scrollIntoView = () => {};
  HTMLImageElement.prototype.decode = async () => {};
  Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => width });
  api.updateMyProfile.mockImplementation(async (_token: string, changes: Partial<Profile>) => ({ profile: profile(changes), token: 't2' }));
});

async function open(changes: Partial<Profile> = {}) {
  api.getMyProfile.mockResolvedValue({ profile: profile(changes) });
  render(
    <MemoryRouter initialEntries={['/puppet']}>
      <Routes><Route path="/puppet" element={<PuppetEditor />} /><Route path="/profile" element={<p>The profile</p>} /></Routes>
    </MemoryRouter>,
  );
  await waitFor(() => expect(button('Save')).toBeEnabled());
}
const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.click(button(name));
const save = async () => { await act(async () => press('Save')); };
const saved = () => { const { puppet, ...rest } = api.updateMyProfile.mock.calls[0]![1] as { puppet: string }; return { look: readLook(puppet), rest }; };
const PICTURE = { avatarImage: 'data:image/jpeg;base64,PUPPET' };
const inHat: Look = { ...DEFAULT_LOOK, hat: 'cap' };

it('saves the choices and the picture, and goes back to the profile', async () => {
  await open();
  press('Hat');
  press('Crown');
  fireEvent.click(within(screen.getByRole('group', { name: 'Hat: Colour' })).getByRole('button', { name: 'Colour 1' }));
  expect(workshop.show).toHaveBeenLastCalledWith({ ...DEFAULT_LOOK, hat: 'crown', hatColor: '#C9F03A' }, { hop: true });
  await save();
  expect(saved()).toEqual({ look: { ...DEFAULT_LOOK, hat: 'crown', hatColor: '#C9F03A' }, rest: PICTURE });
  expect(screen.getByText('The profile')).toBeInTheDocument();
});

it('starts from the puppet that has been saved', async () => {
  await open({ puppet: writeLook(inHat) });
  press('Hat');
  expect(button('Cap')).toHaveAttribute('aria-pressed', 'true');
  // Nothing has been changed, so nothing is asked
  press('Profile');
  expect(screen.getByText('The profile')).toBeInTheDocument();
});

it('a slider shows the puppet while it moves, and the size is kept when it is let go', async () => {
  await open();
  const height = screen.getByRole('slider', { name: 'Height' });
  fireEvent.change(height, { target: { value: '4' } });
  await waitFor(() => expect(workshop.show).toHaveBeenLastCalledWith({ ...DEFAULT_LOOK, height: 4 }, { rough: true }));
  fireEvent.pointerUp(height);
  expect(workshop.show).toHaveBeenLastCalledWith({ ...DEFAULT_LOOK, height: 4 }, { hop: true });
  const pictures = workshop.show.mock.calls.length;
  fireEvent.blur(height);
  expect(workshop.show).toHaveBeenCalledTimes(pictures);
  await save();
  expect(saved().look.height).toBe(4);
});

it.each([['Use the puppet', PICTURE], ['Keep my photo', {}]])('asks before it replaces a photo: %s', async (answer, rest) => {
  width = 160;
  await open({ avatarImage: 'data:image/jpeg;base64,PHOTO' });
  await save();
  expect(api.updateMyProfile).not.toHaveBeenCalled();
  await act(async () => press(answer));
  expect(saved()).toEqual({ look: DEFAULT_LOOK, rest });
});

it('an earlier picture of the puppet is replaced without asking', async () => {
  width = 256;
  await open({ avatarImage: 'data:image/jpeg;base64,OLD' });
  await save();
  expect(saved().rest).toEqual(PICTURE);
});

it('asks before the changes are lost, and keeps them if the page is closed by accident', async () => {
  await open();
  press('Nose');
  press('Carrot');
  press('Profile');
  press('Keep editing');
  expect(readLook(sessionStorage.getItem('bowl-puppet-7')!).nose).toBe('carrot');
  press('Profile');
  press('Leave');
  expect(screen.getByText('The profile')).toBeInTheDocument();
  expect(sessionStorage).toHaveLength(0);
});

it('tells when saving did not work, and nothing is lost', async () => {
  api.updateMyProfile.mockRejectedValue(new Error('Server error. Please try again.'));
  await open();
  press('Surprise me');
  await save();
  expect(screen.getByRole('alert')).toHaveTextContent('Server error');
  expect(button('Save')).toBeEnabled();
  expect(sessionStorage).toHaveLength(1);
});
