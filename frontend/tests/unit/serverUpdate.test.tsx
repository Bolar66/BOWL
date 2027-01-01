import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ConnectionNotice from '../../src/components/ConnectionNotice';
import ServerUpdate from '../../src/components/ServerUpdate';
import { updateBegins, updateEnds } from '../../src/hooks/serverUpdate';

const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><ServerUpdate /></MemoryRouter>);
const later = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const title = () => screen.queryByText('BOWL is being updated');

describe('a new version of the server', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { act(updateEnds); vi.useRealTimers(); });

  it('in the menus has its own view, which closes by itself and does not only flash', () => {
    open('/games');
    act(updateBegins);
    expect(title()).toBeNull();
    later(900);
    expect(title()).toBeInTheDocument();
    act(updateEnds);
    later(500);
    expect(title()).toBeInTheDocument();
    later(2_000);
    expect(title()).toBeNull();
  });

  it('is not told when it is over at once', () => {
    open('/games');
    act(updateBegins);
    later(500);
    act(updateEnds);
    later(5_000);
    expect(title()).toBeNull();
  });

  // A game that is going on can be played to the end, and what is being written is not covered
  it.each(['/last-card/ABCD', '/rps/practice', '/daily', '/shuffleboard/offline', '/profile'])('covers nothing on %s', path => {
    open(path);
    act(updateBegins);
    later(5_000);
    expect(title()).toBeNull();
  });

  it('in a game is told instead of a lost connection', () => {
    const { rerender } = render(<ConnectionNotice connected={false} />);
    expect(screen.getByText(/Connection lost/)).toBeInTheDocument();
    act(updateBegins);
    expect(title()).toBeInTheDocument();
    expect(screen.queryByText(/Connection lost/)).toBeNull();
    act(updateEnds);
    rerender(<ConnectionNotice connected stopped />);
    expect(title()).toBeInTheDocument();
    rerender(<ConnectionNotice connected />);
    expect(title()).toBeNull();
  });

  it('is no longer only an update when nothing answers for minutes', () => {
    render(<ConnectionNotice connected={false} />);
    act(updateBegins);
    later(4 * 60_000);
    expect(screen.getByText(/Connection lost/)).toBeInTheDocument();
  });
});
