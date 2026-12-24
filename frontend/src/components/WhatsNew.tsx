import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Modal from './Modal';
import BowlArt from './BowlArt';
import Icon, { type IconName } from './Icon';
import { markWhatsNewSeen } from '../constants/whatsNew';

const token = (icon: IconName) => <span className="token-art"><Icon name={icon} size={42} /></span>;

// Only the newest things: what has been in the app for a while is found without this
const SLIDES = [
  {
    art: <BowlArt pieces="shuffleboard" />,
    title: 'New game: Shuffleboard',
    text: 'A long waxed table in 3D, for two or against Otto the bot. Slide your weights as near the far end as you dare, and knock the others off.',
    tip: 'A weight that hangs over the end is worth 4 points. Try the spin when something is in the way.',
  },
  {
    art: token('door'),
    title: 'A break doesn’t end the game',
    text: 'If your connection drops or you close the app, join again with the same room code. Your place and your points are waiting.',
    tip: 'Is somebody missing after a pause? The others can go on after 30 seconds.',
  },
  {
    art: token('mail'),
    title: 'Invite straight to a game',
    text: 'Press “Invite to a game” in your friend list and pick a game. Your friend gets a notification that leads straight to your room.',
    tip: 'Turn on notifications at the bottom of the Friends page. On an iPhone they work when BOWL is on the home screen.',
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
