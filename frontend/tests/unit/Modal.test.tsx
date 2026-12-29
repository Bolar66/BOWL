import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLayoutEffect, useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import Modal from '../../src/components/Modal';

// jsdom does no layout, so every element would look hidden to the focus trap
beforeAll(() => {
  Element.prototype.getClientRects = function () { return [{}] as unknown as DOMRectList; };
});

function Page({ onBackdrop }: { onBackdrop?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Avaa</button>
      <Modal open={open} label="Settings" onBackdrop={onBackdrop ?? (() => setOpen(false))}>
        <button>First</button>
        <button>Viimeinen</button>
      </Modal>
    </>
  );
}

describe('Modal', () => {
  it('moves focus into the dialog when it opens', async () => {
    render(<Page />);
    await userEvent.click(screen.getByRole('button', { name: 'Avaa' }));
    expect(screen.getByRole('dialog', { name: 'Settings' })).toHaveFocus();
  });

  it('keeps Tab inside the dialog', async () => {
    render(<Page />);
    await userEvent.click(screen.getByRole('button', { name: 'Avaa' }));
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'First' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Viimeinen' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'First' })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Viimeinen' })).toHaveFocus();
  });

  it('closes with Escape and returns focus to the button that opened it', async () => {
    render(<Page />);
    const opener = screen.getByRole('button', { name: 'Avaa' });
    await userEvent.click(opener);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });

  it('hears a key pressed the moment the dialog is on the page', () => {
    const onBackdrop = vi.fn();
    // The layout effect of the parent runs right after the one of the dialog, and before the page is painted
    function Eager() {
      useLayoutEffect(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); }, []);
      return <Modal open label="Settings" onBackdrop={onBackdrop}>Text</Modal>;
    }
    render(<Eager />);
    expect(onBackdrop).toHaveBeenCalledOnce();
  });

  it('closes when the backdrop is clicked but not when the sheet is', async () => {
    const onBackdrop = vi.fn();
    render(<Page onBackdrop={onBackdrop} />);
    await userEvent.click(screen.getByRole('button', { name: 'Avaa' }));
    await userEvent.click(screen.getByRole('dialog'));
    expect(onBackdrop).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('dialog').parentElement!);
    expect(onBackdrop).toHaveBeenCalledOnce();
  });
});
