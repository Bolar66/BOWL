import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import PlayerProfile from '../../src/pages/PlayerProfile';

const getFriendProfile = vi.hoisted(() => vi.fn());
vi.mock('../../src/api/friends', () => ({ getFriendProfile, removeFriend: vi.fn() }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ token: 't', user: { id: 1, username: 'Ville' }, logout: vi.fn() }) }));
vi.mock('../../src/context/PresenceContext', () => ({ usePresence: () => ({ refresh: vi.fn() }) }));
vi.mock('../../src/components/AppHeader', () => ({ default: () => null }));

it('an address that is not a player tells so and does not load for ever', () => {
  render(<MemoryRouter initialEntries={['/player/abc']}><Routes><Route path="/player/:userId" element={<PlayerProfile />} /></Routes></MemoryRouter>);
  expect(screen.getByRole('alert')).toHaveTextContent('Player not found');
  expect(screen.queryByText('Loading…')).toBeNull();
  expect(getFriendProfile).not.toHaveBeenCalled();
});
