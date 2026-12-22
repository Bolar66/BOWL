import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PickButtons from '../../src/components/PickButtons';

describe('PickButtons', () => {
  it('shows three hands in classic mode and five in Lizard–Spock', () => {
    const { rerender } = render(<PickButtons mode="classic" onPick={vi.fn()} disabled={false} pickedSymbol={null} />);
    expect(screen.getAllByRole('button')).toHaveLength(3);
    rerender(<PickButtons mode="extended" onPick={vi.fn()} disabled={false} pickedSymbol={null} />);
    expect(screen.getAllByRole('button')).toHaveLength(5);
    expect(screen.getByRole('button', { name: /Spock/ })).toHaveAttribute('aria-keyshortcuts', '5');
  });

  it('picks a hand by click and by number key', async () => {
    const onPick = vi.fn();
    render(<PickButtons mode="classic" onPick={onPick} disabled={false} pickedSymbol={null} />);
    await userEvent.click(screen.getByRole('button', { name: /Paper/ }));
    await userEvent.keyboard('3');
    expect(onPick.mock.calls).toEqual([['paper'], ['scissors']]);
  });

  it('marks the chosen hand as pressed', () => {
    render(<PickButtons mode="classic" onPick={vi.fn()} disabled={false} pickedSymbol="rock" />);
    expect(screen.getByRole('button', { name: /Rock/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Scissors/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('ignores clicks and keys when picking is closed', async () => {
    const onPick = vi.fn();
    render(<PickButtons mode="classic" onPick={onPick} disabled pickedSymbol={null} />);
    await userEvent.click(screen.getByRole('button', { name: /Rock/ }));
    await userEvent.keyboard('1');
    expect(onPick).not.toHaveBeenCalled();
  });
});
