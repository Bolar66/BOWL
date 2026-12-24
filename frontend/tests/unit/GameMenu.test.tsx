import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FlagMenu from '../../src/pages/FlagMenu';
import ShuffleboardMenu from '../../src/pages/ShuffleboardMenu';
import TriviaMenu from '../../src/pages/TriviaMenu';
import { NO_CONNECTION } from '../../src/api/request';

const api = vi.hoisted(() => ({ flags: vi.fn(), trivia: vi.fn(), create: vi.fn() }));
vi.mock('../../src/api/flags', () => ({ getFlagRecords: api.flags }));
vi.mock('../../src/api/trivia', () => ({ getTriviaRecords: api.trivia }));
vi.mock('../../src/api/liveRooms', () => ({ createLiveRoom: api.create }));
vi.mock('../../src/context/AuthContext', async () => { const logout = vi.fn(); return { useAuth: () => ({ token: 't', user: { id: 1, username: 'Ville' }, logout }) }; });
vi.mock('../../src/hooks/useMedia', () => ({ COMPACT_OR_LOW: '', useMedia: () => false }));
vi.mock('../../src/components/AppHeader', () => ({ default: () => null }));

const Where = () => <p>at {useLocation().pathname}</p>;
const record = (username: string, best: number) => ({ userId: best, username, best, isMe: false });
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('the front page of a quiz', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.resetAllMocks(); });
  afterEach(() => { vi.useRealTimers(); });

  it('Flag Quiz has its title, and the records follow the chosen level and length', async () => {
    api.flags.mockResolvedValueOnce([record('Aino', 1200)]).mockResolvedValueOnce([]);
    render(<MemoryRouter><FlagMenu /></MemoryRouter>);
    expect(document.title).toContain('Flag Quiz');
    await settle();
    expect(screen.getByText('Aino')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Lottery' }));
    // The records of the other level are not shown while the new ones are loaded
    expect(screen.queryByText('Aino')).toBeNull();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    await settle();
    expect(api.flags.mock.calls).toEqual([['t', 'tourist', 10], ['t', 'lottery', 10]]);
    expect(screen.getByText(/^No results on this level yet/)).toBeInTheDocument();
  });

  it('Brain Bowl loads the records again when it fails, and tells why a room could not be made', async () => {
    api.trivia.mockRejectedValueOnce(new Error('asleep')).mockResolvedValue([record('Matti', 900)]);
    api.create.mockRejectedValue(new Error('Too many rooms in a short time. Wait a moment.'));
    render(<MemoryRouter><TriviaMenu /></MemoryRouter>);
    await settle();
    expect(screen.getByText('The records could not be loaded. Trying again…')).toBeInTheDocument();
    await settle(3_000);
    expect(screen.getByText('Matti')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Play solo/ }));
    await settle();
    expect(api.create).toHaveBeenCalledWith('trivia', 't', { solo: true });
    expect(screen.getByRole('alert')).toHaveTextContent('Too many rooms in a short time.');
    expect(screen.getByRole('button', { name: /^Play solo/ })).toBeEnabled();
  });

  it('shuffleboard alone does not need the server, but a room does', async () => {
    api.create.mockRejectedValue(new Error(NO_CONNECTION));
    render(<MemoryRouter initialEntries={['/shuffleboard']}><Where /><ShuffleboardMenu /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /^Play with friends/ }));
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent('No connection to the server.');
    fireEvent.click(screen.getByRole('button', { name: /^Play solo/ }));
    await settle();
    expect(screen.getByText('at /shuffleboard/offline')).toBeInTheDocument();
  });
});
