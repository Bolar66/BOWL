import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PauseMenu from '../../src/components/PauseMenu';
import ReadyCheckModal from '../../src/components/ReadyCheckModal';
import { listNames } from '../../src/constants/names';
import { useGoOn } from '../../src/hooks/useGoOn';

describe('when the wait is over', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it('is counted from the latest message of the server', async () => {
    const { result, rerender } = renderHook(({ message }) => useGoOn(message), { initialProps: { message: { goOnInMs: 1_000 } as { goOnInMs: number | null } | null } });
    await pass(900);
    // Somebody was not ready after all, or the others became ready later
    rerender({ message: { goOnInMs: 1_000 } });
    await pass(900);
    expect(result.current).toBe(false);
    await pass(100);
    expect(result.current).toBe(true);
    rerender({ message: { goOnInMs: null } });
    expect(result.current).toBe(false);
    rerender({ message: { goOnInMs: 0 } });
    expect(result.current).toBe(true);
    rerender({ message: null });
    expect(result.current).toBe(false);
  });
});

describe('going on without a player who does not answer', () => {
  const menu = (props: Partial<Parameters<typeof PauseMenu>[0]>) => render(
    <PauseMenu visible iAmReady waitingFor={['Aino', 'Matti']} pausedByName="Aino" onToggleReady={vi.fn()} onOpenAudio={vi.fn()} onOpenChat={vi.fn()} unread={0} lastMessage={null} onExit={vi.fn()} {...props} />,
  );

  it('the pause menu offers it only when it is possible and I am ready myself', () => {
    const onGoOn = vi.fn();
    const { unmount } = menu({ onGoOn });
    fireEvent.click(screen.getByRole('button', { name: 'Go on without Aino and Matti' }));
    expect(onGoOn).toHaveBeenCalledOnce();
    unmount();
    menu({ onGoOn, iAmReady: false, waitingFor: ['you', 'Matti'] }).unmount();
    menu({});
    expect(screen.queryByRole('button', { name: /^Go on without/ })).toBeNull();
    expect(screen.getByText(/^Still waiting for Aino and Matti\./)).toBeInTheDocument();
  });

  it('the ready check offers it in the place of waiting', () => {
    const onGoOn = vi.fn();
    const players = [{ userId: 1, username: 'Ville' }, { userId: 2, username: 'Aino' }];
    const check = (go?: () => void) => (
      <ReadyCheckModal visible reason="game-start" readyNames={['Ville']} players={players} myUsername="Ville" mode="classic" winsRequired={3} decider={[]} onReady={vi.fn()} onGoOn={go} onExit={vi.fn()} />
    );
    const { rerender } = render(check());
    expect(screen.getByRole('button', { name: 'Waiting for Aino' })).toBeDisabled();
    rerender(check(onGoOn));
    fireEvent.click(screen.getByRole('button', { name: 'Go on without Aino' }));
    expect(onGoOn).toHaveBeenCalledOnce();
  });

  it('names are listed as in a sentence', () => {
    expect([[], ['A'], ['A', 'B'], ['A', 'B', 'C']].map(listNames)).toEqual(['', 'A', 'A and B', 'A, B and C']);
  });
});
