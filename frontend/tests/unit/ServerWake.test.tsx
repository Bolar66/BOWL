import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ServerWake from '../../src/components/ServerWake';
import WakeReaction from '../../src/components/WakeReaction';

const press = (button: HTMLElement) => fireEvent.keyDown(button, { key: 'Enter' });

describe('WakeReaction', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    vi.spyOn(Math, 'random').mockReturnValue(0); // the server wakes up after the shortest wait
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('tapping too early gives no result', () => {
    const onPlay = vi.fn();
    render(<WakeReaction onPlay={onPlay} />);
    const target = screen.getByRole('button');
    press(target);
    expect(onPlay).toHaveBeenCalled();
    press(target);
    expect(screen.getByText(/Liian aikaisin!/)).toBeInTheDocument();
    expect(localStorage.getItem('bowl-wake-best')).toBeNull();
  });

  it('measures the reaction time and stores the record on the device', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValueOnce(1000).mockReturnValueOnce(1234);
    render(<WakeReaction onPlay={() => {}} />);
    const target = screen.getByRole('button');
    press(target);
    act(() => { vi.advanceTimersByTime(1200); });
    expect(target).toHaveAccessibleName('Nyt!');
    press(target);
    expect(now).toHaveBeenCalledTimes(2);
    expect(screen.getByText('234 ms')).toBeInTheDocument();
    expect(screen.getByText(/uusi ennätys/)).toBeInTheDocument();
    expect(localStorage.getItem('bowl-wake-best')).toBe('234');
  });

  it('a slower time does not replace the record', () => {
    localStorage.setItem('bowl-wake-best', '200');
    vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValueOnce(350);
    render(<WakeReaction onPlay={() => {}} />);
    const target = screen.getByRole('button');
    press(target);
    act(() => { vi.advanceTimersByTime(1200); });
    press(target);
    expect(screen.getByText('350 ms')).toBeInTheDocument();
    expect(screen.queryByText(/uusi ennätys/)).not.toBeInTheDocument();
    expect(localStorage.getItem('bowl-wake-best')).toBe('200');
  });
});

describe('ServerWake', () => {
  let wakeUp: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    // The server answers only when the test calls wakeUp()
    vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { wakeUp = () => resolve({ ok: true }); })));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function serverWakes() {
    await act(async () => { wakeUp(); await Promise.resolve(); });
  }

  it('closes by itself if the user did not play', async () => {
    render(<ServerWake />);
    act(() => { vi.advanceTimersByTime(1600); });
    expect(screen.getByText('Herätetään palvelinta…')).toBeInTheDocument();
    await serverWakes();
    expect(screen.queryByText('Herätetään palvelinta…')).not.toBeInTheDocument();
    expect(screen.queryByText('Palvelin on hereillä!')).not.toBeInTheDocument();
  });

  it('does not interrupt a game: tells that the server is awake and waits for the Jatka button', async () => {
    render(<ServerWake />);
    act(() => { vi.advanceTimersByTime(1600); });
    press(screen.getByRole('button', { name: /Herätä palvelin/ }));
    await serverWakes();
    expect(screen.getByText('Palvelin on hereillä!')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Jatka' }));
      vi.advanceTimersByTime(100); // exit animation
    });
    expect(screen.queryByText('Palvelin on hereillä!')).not.toBeInTheDocument();
  });
});
