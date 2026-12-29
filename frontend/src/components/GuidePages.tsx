import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Modal from './Modal';
import './GuidePages.css';

export interface GuidePage { art: ReactNode; title: string; text: string }

// How a game is played, one thing at a time: a picture and a few words on each page
export default function GuidePages({ open, pages, className = '', onClose }: { open: boolean; pages: readonly GuidePage[]; className?: string; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [forward, setForward] = useState(true);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setIndex(0);
  }
  const page = pages[index]!;
  const last = index === pages.length - 1;
  const go = (step: 1 | -1) => {
    const next = index + step;
    if (next < 0 || next >= pages.length) return;
    setForward(step > 0);
    setIndex(next);
  };

  return (
    <Modal open={open} label="How to play" onBackdrop={onClose}>
      <div className={`guide ${className}`}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={index} className="guide-page"
            initial={{ opacity: 0, x: forward ? 24 : -24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: forward ? -24 : 24 }} transition={{ duration: 0.18 }}
            drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.25} dragDirectionLock
            onDragEnd={(_, { offset }) => { if (Math.abs(offset.x) > 60) go(offset.x < 0 ? 1 : -1); }}
          >
            <div className="guide-screen">{page.art}</div>
            <div aria-live="polite">
              <h2 className="sheet-title">{page.title}</h2>
              <p>{page.text}</p>
            </div>
          </motion.div>
        </AnimatePresence>
        <div className="whats-new-dots" role="img" aria-label={`Page ${index + 1} of ${pages.length}`}>
          {pages.map((_, i) => <span key={i} className={i === index ? 'active' : ''} />)}
        </div>
        <div className="whats-new-actions">
          {index > 0
            ? <button className="btn btn-ghost" onClick={() => go(-1)}>Back</button>
            : <button className="btn btn-ghost" onClick={onClose}>Skip</button>}
          <button className="btn btn-primary" onClick={() => (last ? onClose() : go(1))}>{last ? 'Got it' : 'Next'}</button>
        </div>
      </div>
    </Modal>
  );
}
