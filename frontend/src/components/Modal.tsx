import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface ModalProps {
  open: boolean;
  label: string;
  children: ReactNode;
  onBackdrop?: () => void;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// The shared base for dialogs: a panel rising from the bottom on mobile, in the middle on larger screens.
// With a keyboard: focus moves into the dialog when it opens and back to the button that opened it when it
// closes, Tab stays inside the dialog, and Esc closes it (if it can be closed by tapping the backdrop).
export default function Modal({ open, label, children, onBackdrop }: ModalProps) {
  const sheet = useRef<HTMLDivElement>(null);
  const onClose = useRef(onBackdrop);
  useEffect(() => { onClose.current = onBackdrop; });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const el = sheet.current;
    // If a field in the dialog took the focus itself (autoFocus), it keeps it
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    return () => {
      if (opener && opener.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    };
  }, [open]);

  // Before the dialog is painted, so that a key pressed the moment it is seen is not lost
  useLayoutEffect(() => {
    if (!open) return;
    const el = sheet.current;
    const onKey = (e: KeyboardEvent) => {
      if (!el) return;
      // Of dialogs on top of each other, only the topmost reacts
      const dialogs = document.querySelectorAll('[aria-modal="true"]');
      if (dialogs[dialogs.length - 1] !== el) return;
      if (e.key === 'Escape' && onClose.current) {
        e.preventDefault();
        onClose.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(i => i.getClientRects().length > 0);
      if (items.length === 0) { e.preventDefault(); el.focus(); return; }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === el || !el.contains(active))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (active === last || !el.contains(active))) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => { if (e.target === e.currentTarget) onBackdrop?.(); }}
        >
          <motion.div
            ref={sheet}
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-label={label}
            tabIndex={-1}
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 30 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
