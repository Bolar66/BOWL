import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Modal from './Modal';
import BowlArt from './BowlArt';
import { BowlMark } from './BowlLogo';
import Icon, { type IconName } from './Icon';
import { SHOW_NAME } from '../constants/trivia';
import { markWhatsNewSeen } from '../constants/whatsNew';

const token = (icon: IconName) => <span className="token-art"><Icon name={icon} size={42} /></span>;

const SLIDES = [
  {
    art: <BowlArt pieces="trivia" />,
    title: `New game: ${SHOW_NAME}`,
    text: 'A trivia show in a 3D TV studio, for 1–6 players. The host is a bowl, everyone has a podium, and there are 700 questions about seven topics.',
    tip: 'Turn the sound on: the host speaks, and the audience cheers for you.',
  },
  {
    art: token('trophy'),
    title: 'Win pots and steal them',
    text: 'Every topic has a pot that grows until somebody picks it. Pick one and answer well, and it’s yours. If you miss, the others steal it. Right answers in a row and secret chips make the pots even bigger.',
    tip: 'Everyone picks equally often, and a small contest at the start decides who goes first.',
  },
  {
    art: token('globe'),
    title: 'BOWL speaks English',
    text: 'The whole app is now in English, so that all your friends can join in.',
    tip: 'In the Flag Quiz you can still type the names of the countries in Finnish, too.',
  },
  {
    art: <BowlArt pieces="flags" />,
    title: 'Flag Quiz',
    text: 'Recognise the flags of the world on four levels: Tourist, Backpacker, Globetrotter and Lottery. Play alone and set records, or challenge your friends in the same room.',
    tip: 'When you type an answer, both English and Finnish names count, and a small spelling mistake still gives half the points.',
  },
  {
    art: <BowlMark size={104} />,
    title: 'KPSL is now BOWL',
    text: 'A bowlful of games with friends. All the games are in the game menu, and dice games are on their way.',
    tip: 'On an iPhone: remove the old icon and add BOWL to the home screen again to get the new logo.',
  },
  {
    art: token('friends'),
    title: 'Friends',
    text: 'The Friends button at the top shows your friend code (such as K7M-4QX). Share it with a friend, or enter theirs to send them a friend request.',
    tip: 'The list shows who is online and who is playing right now. Friends need an account, so as a guest you first add a password in your profile.',
  },
  {
    art: token('mail'),
    title: 'Invite to a game',
    text: 'Press “Invite to a game” in your friend list and pick a game, or press “Invite a friend” in a game room. Your friend gets a notification that leads straight to your room.',
    tip: 'Turn on notifications at the bottom of the Friends page. On an iPhone they work when BOWL is on the home screen.',
  },
  {
    art: token('chart'),
    title: 'Profile and stats',
    text: 'Add a cover picture and a short bio to your profile. Friends see your profile, your picks and the games you’ve played against each other. Stats can cover all your games, the last 5 or 20, or the last 30 days.',
    tip: 'Tap a friend in your friend list to see their profile.',
  },
  {
    art: token('theme'),
    title: 'Light theme and chat',
    text: 'The app follows the dark or light mode of your phone. You can also choose the theme yourself in your profile, under Appearance.',
    tip: 'During a game the speech bubble button sends emotes and messages, which appear in bubbles next to the players.',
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
