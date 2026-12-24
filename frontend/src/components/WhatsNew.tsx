import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Modal from './Modal';
import BowlArt from './BowlArt';
import DailyBowl from './daily/DailyBowl';
import Icon from './Icon';
import { today } from '../constants/daily';
import { markWhatsNewSeen } from '../constants/whatsNew';

// Only the newest things: what has been in the app for a while is found without this
const SLIDES = [
  {
    art: <BowlArt pieces="kpsl" />,
    title: 'Rock Paper Scissors for a crowd',
    text: 'Knockout is a cup for 3–8: two play, and the others guess who goes through. On your own, try Beat the Bowl. It learns how you play.',
    tip: 'Too few of you for a cup? Add bots.',
  },
  {
    art: <BowlArt pieces="trivia" />,
    title: 'Brain Bowl: Ten Bowls',
    text: 'One question, ten answers. Each right one is worth more than the one before, and a wrong one takes it all away.',
    tip: 'The host now reads the explanations aloud, too. You can turn that off in the lobby.',
  },
  {
    art: <DailyBowl date={String(Number(today().slice(8)))} credits={[]} still />,
    title: 'The Daily Bowl',
    text: 'Five tasks a day, the same for everyone, and one try at each. Share your result as five squares, and compare it with your friends.',
    tip: 'It is at the top of the front page, above the games.',
  },
];

// What's new: opens once in the game menu and can be opened again from a link
export default function WhatsNew({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setIndex(0);
  }

  const slide = SLIDES[index]!;
  const last = index === SLIDES.length - 1;

  function close() {
    markWhatsNewSeen();
    onClose();
  }

  return (
    <Modal open={open} label="New in BOWL" onBackdrop={close}>
      <div className="whats-new">
        <p className="eyebrow whats-new-eyebrow">New in BOWL, {index + 1}/{SLIDES.length}</p>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={index}
            className="whats-new-slide"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.2 }}
          >
            <div className="whats-new-art">{slide.art}</div>
            <h2 className="sheet-title">{slide.title}</h2>
            <p className="whats-new-text">{slide.text}</p>
            <p className="whats-new-tip"><Icon name="bulb" size={20} />{slide.tip}</p>
          </motion.div>
        </AnimatePresence>
        <div className="whats-new-dots" aria-hidden="true">
          {SLIDES.map((_, i) => <span key={i} className={i === index ? 'active' : ''} />)}
        </div>
        <div className="whats-new-actions">
          {index > 0
            ? <button className="btn btn-ghost" onClick={() => setIndex(i => i - 1)}>Back</button>
            : <button className="btn btn-ghost" onClick={close}>Skip</button>}
          <button className="btn btn-primary" onClick={() => (last ? close() : setIndex(i => i + 1))}>
            {last ? 'Let’s go!' : 'Next'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
