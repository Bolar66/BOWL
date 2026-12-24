import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import FlagRoom from '../../src/pages/FlagRoom';

vi.hoisted(() => { window.matchMedia = (() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as never; });
const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('../../src/api/liveRooms', () => ({ createLiveRoom: create }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ token: 'token', user: { id: 1, username: 'Aino' }, logout: () => {} }) }));
vi.mock('../../src/components/flags/FlagGameOverView', () => ({ default: ({ onPractice }: { onPractice: (codes: string[]) => void }) => <button onClick={() => onPractice(['fi'])}>Practise</button> }));
vi.mock('../../src/hooks/useFlagRoom', () => ({ useFlagRoom: () => ({
  room: { roomCode: 'AAAA', players: [], settings: { count: 10 } }, phase: 'over', over: {}, solo: true, connected: true, myResults: [],
  chat: { notice: '', unread: 0, bubbles: {}, messages: [] },
}) }));

it('tells when a practice game could not be opened, and opens only one at a time', async () => {
  render(<MemoryRouter><FlagRoom /></MemoryRouter>);
  create.mockRejectedValueOnce(new Error('No connection to the server.'));
  const button = screen.getByRole('button', { name: 'Practise' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect((await screen.findByRole('alert')).textContent).toBe('No connection to the server.');
  expect(create).toHaveBeenCalledOnce();

  create.mockResolvedValueOnce('BBBB');
  fireEvent.click(button);
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(create).toHaveBeenLastCalledWith('flags', 'token', { solo: true, practice: ['fi'] });
});
