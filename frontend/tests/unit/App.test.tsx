import { useEffect } from 'react';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App';

const { visits } = vi.hoisted(() => ({ visits: [] as string[] }));

// A room that tells when it is entered and left
function FakeRoom() {
  useEffect(() => {
    const { pathname } = location;
    visits.push(`in ${pathname}`);
    return () => { visits.push(`out ${pathname}`); };
  }, []);
  return <h1>A room</h1>;
}
vi.mock('../../src/pages/Room', () => ({ default: () => <FakeRoom /> }));
vi.mock('../../src/pages/FlagRoom', () => ({ default: () => <FakeRoom /> }));
vi.mock('../../src/pages/TriviaRoom', () => ({ default: () => <FakeRoom /> }));
vi.mock('../../src/context/AuthContext', () => ({ AuthProvider: ({ children }: { children: React.ReactNode }) => children, useAuth: () => ({ token: 'token' }) }));
vi.mock('../../src/context/PresenceContext', () => ({ PresenceProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('../../src/components/ServerWake', () => ({ default: () => null }));
vi.mock('../../src/constants/music', () => ({ setMusic: vi.fn() }));

describe('App', () => {
  beforeEach(() => { visits.length = 0; });

  it.each(['/room', '/flag-quiz', '/trivia'])('leaves the first room when an invite leads to another one (%s)', async path => {
    history.replaceState(null, '', `${path}/AAAA`);
    const { unmount } = render(<App />);
    await screen.findByText('A room');
    act(() => {
      history.pushState(null, '', `${path}/BBBB`);
      dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(visits).toEqual([`in ${path}/AAAA`, `out ${path}/AAAA`, `in ${path}/BBBB`]);
    unmount();
  });
});
