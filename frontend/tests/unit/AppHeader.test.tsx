import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import AppHeader from '../../src/components/AppHeader';

vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, username: 'Ville' } }) }));
vi.mock('../../src/context/PresenceContext', () => ({ usePresence: () => ({ incomingCount: 0 }) }));

it('the link to the own profile is called what it says on the screen, and tells where it goes', () => {
  render(<MemoryRouter><AppHeader left={null} /></MemoryRouter>);
  const link = screen.getByRole('link', { name: 'Ville Your profile' });
  expect(link).toHaveAttribute('href', '/profile');
  expect(link).not.toHaveAttribute('aria-label');
});
