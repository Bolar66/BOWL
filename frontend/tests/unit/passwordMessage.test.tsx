import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import Profile from '../../src/pages/Profile';

// The page reads the theme of the device as it loads, and jsdom has none
const api = vi.hoisted(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  return { getMyProfile: vi.fn(), setPassword: vi.fn() };
});
vi.mock('../../src/api/profile', () => api);
// The page asks for the profile again when these change, so they have to stay the same
const auth = vi.hoisted(() => ({ token: 't', user: { id: 1, username: 'Ville' }, setAuth: vi.fn(), logout: vi.fn(), signOut: vi.fn() }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../src/components/AppHeader', () => ({ default: () => null }));

const profile = { id: 1, username: 'Ville', email: null, pendingEmail: null, bio: null, createdAt: '2026-12-01T10:00:00Z' };
beforeEach(() => { api.setPassword.mockReset().mockResolvedValue({ profile: { ...profile, isGuest: false }, token: 'new' }); });

async function save(isGuest: boolean) {
  const stats = { range: 'all', games: [], symbols: [], recent: [], opponents: [] };
  api.getMyProfile.mockResolvedValue({ profile: { ...profile, isGuest }, stats, flagStats: [], triviaStats: [] });
  await act(async () => { render(<MemoryRouter><Profile /></MemoryRouter>); });
  fireEvent.click(screen.getAllByRole('button', { name: isGuest ? 'Add a password' : 'Change password' })[0]!);
  const dialog = within(screen.getByRole('dialog', { name: 'Password' }));
  for (const field of ['Password', 'Current password', 'New password']) {
    const input = dialog.queryByLabelText(field);
    if (input) fireEvent.change(input, { target: { value: 'kulho-koe-2026' } });
  }
  await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Save' })); });
  return dialog.getByRole('heading').textContent;
}

it('a guest who adds a password hears that the profile is saved', async () => {
  expect(await save(true)).toBe('Profile saved');
});

it('somebody who changes the password hears that it is changed', async () => {
  expect(await save(false)).toBe('Password changed');
});
