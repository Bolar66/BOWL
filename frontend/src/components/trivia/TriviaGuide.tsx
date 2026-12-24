import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { POT_STEP } from '../../../../shared/trivia';
import { SHOW_NAME } from '../../constants/trivia';
import Modal from '../Modal';
import { BowlsArt, ChipsArt, DareArt, KindsArt, PotsArt, PrizeArt, StreaksArt, WelcomeArt } from './guideArt';

interface Page { art: ReactNode; title: string; text: string }

const pagesFor = (solo: boolean): Page[] => [
  {
    art: <WelcomeArt solo={solo} />,
    title: `Welcome to ${SHOW_NAME}`,
    text: solo
      ? 'It’s just you and the host, a bowl. Pick a topic, answer the question and collect as many points as you can.'
      : 'Everyone answers the same question, and the most points at the end wins. A small contest decides who starts, and everyone picks a topic equally often.',
  },
  {
    art: <PotsArt />,
    title: 'Every topic has a pot',
    text: `${solo ? 'Before each question' : 'On your turn'} you pick a topic and play for its pot of extra points. The pots start empty and grow by ${POT_STEP} whenever another topic is picked.`,
  },
  {
    art: <PrizeArt solo={solo} />,
    title: 'Win the pot or lose it',
    text: solo
      ? 'Answer well, and the pot is yours on top of the points for your answer. If you miss, the bowl eats it.'
      : 'Pick a topic and answer well, and its pot is yours. If you miss, the others who knew share it. If nobody knows, the pot stays and keeps growing.',
  },
  {
    art: <KindsArt solo={solo} />,
    title: 'Six kinds of questions',
    text: 'A right answer gives about 100 points, and up to 50 more for speed. No need to rush the reading: the clock starts when the host has finished.',
  },
  solo ? {
    art: <StreaksArt />,
    title: 'Build a streak',
    text: 'Save the boost for a topic you’re sure of. You add it to the pot when you pick. And keep the sound on, because the host has a lot to say!',
  } : {
    art: <ChipsArt />,
    title: 'Make the pots bigger',
    text: 'Raise a pot you’re going to pick yourself, or one you hope to steal. And keep the sound on, because the host has a lot to say!',
  },
];

const pagesOfTen = (solo: boolean): Page[] => [
  {
    art: <BowlsArt />,
    title: 'Ten bowls, ten answers',
    text: `Every question has ten answers, each on its own bowl. Four to seven of them are right. ${solo ? 'Open' : 'Take turns to open'} the ones that you think are right.`,
  },
  {
    art: <DareArt />,
    title: 'Dare or stop',
    text: `A right answer gives points, and the next one is worth even more. ${solo ? 'Before each bowl' : 'On your turn'} you can also stop and keep what you have. Open a wrong one, and you lose the points of that question.`,
  },
];

// How the show works, told on the big screen of the studio one thing at a time
export default function TriviaGuide({ open, solo, ten, onClose }: { open: boolean; solo: boolean; ten: boolean; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [forward, setForward] = useState(true);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setIndex(0);
  }
  const pages = ten ? pagesOfTen(solo) : pagesFor(solo);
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
      <div className="trivia-guide">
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
