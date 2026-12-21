import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TouchKeyboard from '../../src/components/flags/TouchKeyboard';
import { NAME_MAX_LENGTH, typeKey } from '../../src/components/flags/typeKey';

const type = (keys: string) => [...keys].reduce(typeKey, '');

describe('typeKey', () => {
  it('writes each word with a capital', () => {
    expect(type('SUOMI')).toBe('Suomi');
    expect(type('UUSI SEELANTI')).toBe('Uusi Seelanti');
    expect(type('ÅLAND')).toBe('Åland');
  });

  it('does not start with a space, repeat it, or go past the longest name', () => {
    expect(type('  A  B')).toBe('A B');
    expect(typeKey('a'.repeat(NAME_MAX_LENGTH), 'B')).toHaveLength(NAME_MAX_LENGTH);
  });
});

describe('TouchKeyboard', () => {
  afterEach(() => vi.useRealTimers());

  function setup(props: Partial<Parameters<typeof TouchKeyboard>[0]> = {}) {
    const calls = { onKey: vi.fn(), onErase: vi.fn(), onHint: vi.fn() };
    render(<TouchKeyboard disabled={false} canSubmit hintsLeft={2} {...calls} {...props} />);
    return calls;
  }

  it('types when the finger lands, and only once per press', () => {
    const { onKey } = setup();
    const key = screen.getByRole('button', { name: 'Ä' });
    fireEvent.pointerDown(key);
    fireEvent.pointerUp(key);
    fireEvent.click(key, { detail: 1 });
    expect(onKey.mock.calls).toEqual([['Ä']]);
  });

  it('types with a click that has no finger (screen reader)', () => {
    const { onKey } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'K' }), { detail: 0 });
    expect(onKey).toHaveBeenCalledWith('K');
  });

  it('goes on erasing while the key is held', () => {
    vi.useFakeTimers();
    const { onErase } = setup();
    const erase = screen.getByRole('button', { name: 'Pyyhi' });
    fireEvent.pointerDown(erase);
    vi.advanceTimersByTime(700);
    const held = onErase.mock.calls.length;
    expect(held).toBeGreaterThan(3);
    fireEvent.pointerUp(erase);
    vi.advanceTimersByTime(700);
    expect(onErase).toHaveBeenCalledTimes(held);
  });

  it('stops erasing when the answer is locked', () => {
    vi.useFakeTimers();
    const onErase = vi.fn();
    const keyboard = (disabled: boolean) => <TouchKeyboard disabled={disabled} canSubmit hintsLeft={null} onKey={() => {}} onErase={onErase} onHint={() => {}} />;
    const { rerender } = render(keyboard(false));
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Pyyhi' }));
    rerender(keyboard(true));
    vi.advanceTimersByTime(1000);
    expect(onErase).toHaveBeenCalledTimes(1);
  });

  it('offers the first letter only while there are hints', () => {
    const { onHint } = setup();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Näytä alkukirjain, 2 vinkkiä jäljellä' }));
    expect(onHint).toHaveBeenCalledOnce();
  });
});
