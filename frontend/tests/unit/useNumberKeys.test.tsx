import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useNumberKeys } from '../../src/hooks/useNumberKeys';

function Keys({ actions, enabled = true, withInput = false, withDialog = false }: {
  actions: ((() => void) | null)[]; enabled?: boolean; withInput?: boolean; withDialog?: boolean;
}) {
  useNumberKeys(actions, enabled);
  return (
    <>
      {withInput && <input aria-label="Answer" />}
      {withDialog && <div role="dialog" aria-modal="true" aria-label="Pause" />}
    </>
  );
}

describe('useNumberKeys', () => {
  it('runs the action of the pressed number', async () => {
    const first = vi.fn(), second = vi.fn();
    render(<Keys actions={[first, second]} />);
    await userEvent.keyboard('2');
    expect(second).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();
  });

  it('ignores numbers without an action and unavailable choices', async () => {
    const first = vi.fn();
    render(<Keys actions={[first, null]} />);
    await userEvent.keyboard('2');
    await userEvent.keyboard('9');
    await userEvent.keyboard('0');
    expect(first).not.toHaveBeenCalled();
  });

  it('0 is the tenth choice', async () => {
    const tenth = vi.fn();
    render(<Keys actions={[...Array<null>(9).fill(null), tenth]} />);
    await userEvent.keyboard('0');
    expect(tenth).toHaveBeenCalledOnce();
  });

  it('does nothing while disabled', async () => {
    const first = vi.fn();
    render(<Keys actions={[first]} enabled={false} />);
    await userEvent.keyboard('1');
    expect(first).not.toHaveBeenCalled();
  });

  it('lets the player type numbers into a text field', async () => {
    const first = vi.fn();
    render(<Keys actions={[first]} withInput />);
    const input = screen.getByRole('textbox', { name: 'Answer' });
    await userEvent.type(input, '1');
    expect(input).toHaveValue('1');
    expect(first).not.toHaveBeenCalled();
  });

  it('stays quiet while a dialog is open over the game', async () => {
    const first = vi.fn();
    render(<Keys actions={[first]} withDialog />);
    await userEvent.keyboard('1');
    expect(first).not.toHaveBeenCalled();
  });

  it('ignores shortcuts with modifier keys', async () => {
    const first = vi.fn();
    render(<Keys actions={[first]} />);
    await userEvent.keyboard('{Control>}1{/Control}');
    expect(first).not.toHaveBeenCalled();
  });
});
