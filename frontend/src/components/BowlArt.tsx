import type { CSSProperties, ReactNode } from 'react';
import { motion } from 'framer-motion';
import Avatar, { type AvatarData } from './Avatar';
import type { Topic } from '../../../shared/trivia';
import { SYMBOL_INFO } from '../constants/symbols';
import { TOPIC_INFO } from '../constants/trivia';
import './BowlArt.css';

// Pictures made of the logo's own idea: a bowl, and the pieces of a game sticking out of it. Every game has a
// bowl of its own. The sizes are relative to the width of the picture (container units in BowlArt.css), so the
// same drawing works on a small phone and as the hero of a wide screen.

interface Piece {
  // Place in the bowl: sideways and up from the middle of the rim, in per cent of the width of the picture
  x: number;
  y: number;
  rotate: number;
  body: ReactNode;
}

const hand = (symbol: string) => <span className="art-card">{SYMBOL_INFO[symbol]!.emoji}</span>;
const flag = (src: string) => <img className="art-flag" src={src} alt="" draggable={false} />;
const localFlag = (code: string) => flag(`/flags/${code}.svg`);
const die = (
  <svg className="art-die" viewBox="0 0 40 40">
    <rect className="art-die-body" width="40" height="40" rx="10" />
    <circle cx="11.5" cy="11.5" r="3.8" /><circle cx="28.5" cy="11.5" r="3.8" /><circle cx="20" cy="20" r="3.8" />
    <circle cx="11.5" cy="28.5" r="3.8" /><circle cx="28.5" cy="28.5" r="3.8" />
  </svg>
);
const ball = <span className="art-ball" />;
const ring = <span className="art-ring" />;

// The balls that the host of the trivia show juggles
const topicBall = (topic: Topic, lime = false) => (
  <svg className={`art-topic ${lime ? 'lime' : ''}`} viewBox="0 0 48 48"><circle cx="24" cy="24" r="24" /><path transform="translate(9 9) scale(1.25)" d={TOPIC_INFO[topic].path} /></svg>
);

// The weights of the shuffleboard table: steel, with a cap in the colour of the side
const weight = (side: 'orange' | 'blue') => (
  <svg className={`art-weight ${side}`} viewBox="0 0 96 70">
    <path className="art-steel" d="M4 38v10c0 11 20 20 44 20s44-9 44-20V38Z" />
    <path className="art-groove" d="M4 45c0 11 20 20 44 20s44-9 44-20v3c0 11-20 20-44 20S4 59 4 48Z" />
    <ellipse className="art-steel-top" cx="48" cy="37" rx="44" ry="20" />
    <path className="art-cap" d="M12 25v7c0 9 16 16 36 16s36-7 36-16v-7Z" />
    <ellipse className="art-cap-top" cx="48" cy="24" rx="36" ry="16" />
    <path className="art-mark" d="M30 22c0-3 36-3 36 0 0 7-7 11-18 11S30 29 30 22Z" />
  </svg>
);

const PIECES: Record<'kpsl' | 'flags' | 'trivia' | 'shuffleboard' | 'all', Piece[]> = {
  kpsl: [
    { x: -25, y: 7, rotate: -14, body: hand('rock') },
    { x: 25, y: 7, rotate: 14, body: hand('scissors') },
    { x: 0, y: 15, rotate: 0, body: hand('paper') },
  ],
  flags: [
    { x: -25, y: 9, rotate: -16, body: localFlag('jp') },
    { x: 25, y: 10, rotate: 15, body: localFlag('br') },
    { x: -11, y: 19, rotate: -6, body: localFlag('fi') },
    { x: 13, y: 12, rotate: 6, body: localFlag('ke') },
  ],
  trivia: [
    { x: -28, y: 5, rotate: -12, body: topicBall('world') },
    { x: 28, y: 5, rotate: 12, body: topicBall('science') },
    { x: -14, y: 25, rotate: -6, body: topicBall('history') },
    { x: 15, y: 27, rotate: 8, body: topicBall('culture', true) },
    { x: 0, y: 3, rotate: 4, body: topicBall('food') },
  ],
  shuffleboard: [
    { x: -23, y: 7, rotate: -17, body: weight('blue') },
    { x: 23, y: 8, rotate: 15, body: weight('orange') },
    { x: -1, y: 25, rotate: -4, body: weight('orange') },
  ],
  all: [
    { x: -27, y: 15, rotate: -16, body: localFlag('fi') },
    { x: 28, y: 15, rotate: 15, body: localFlag('jp') },
    { x: -12, y: 25, rotate: -8, body: hand('rock') },
    { x: 13, y: 27, rotate: 9, body: hand('scissors') },
    { x: -31, y: 8, rotate: 0, body: ball },
    { x: 1, y: 10, rotate: -14, body: die },
    { x: 32, y: 7, rotate: 0, body: ring },
  ],
};

// The places of the player's own flags in the bowl of a result page
const FLAG_PLACES = [
  { x: -25, y: 9, rotate: -16 }, { x: 25, y: 10, rotate: 15 }, { x: -9, y: 20, rotate: -5 },
  { x: 14, y: 19, rotate: 9 }, { x: -19, y: 2, rotate: -8 }, { x: 18, y: 2, rotate: 6 },
];

const MIDDLE_FIRST = [2, 3, 0, 1, 4, 5].map(i => FLAG_PLACES[i]!);

interface BowlArtProps {
  pieces: keyof typeof PIECES;
  // The pieces fall into the bowl one by one when the picture opens
  drop?: boolean;
  // The winners of a game rise from the bowl in front of its pieces
  heroes?: AvatarData[];
  // Pictures of flags in the place of the default ones (e.g. the ones the player recognised)
  flags?: string[];
  className?: string;
}

const HERO_SIZE = 92;

export default function BowlArt({ pieces, drop = false, heroes = [], flags, className = '' }: BowlArtProps) {
  // Next to a winner the flags go to the sides, otherwise the middle is filled first
  const places = heroes.length > 0 ? FLAG_PLACES : MIDDLE_FIRST;
  const own = flags?.slice(0, places.length).map((src, i) => ({ ...places[i]!, body: flag(src) }));
  // The heroes take the place of the pieces in the middle
  const base = own ?? (heroes.length > 0 ? PIECES[pieces].slice(0, 2) : PIECES[pieces]);
  const all: Piece[] = [
    ...base,
    ...heroes.slice(0, 3).map((hero, i, list) => ({
      x: (i - (list.length - 1) / 2) * 34, y: 20, rotate: 0,
      body: <Avatar player={hero} size={HERO_SIZE} />,
    })),
  ];
  return (
    <span className={`bowl-art bowl-art-${pieces} ${className}`} aria-hidden="true">
      {all.map((piece, i) => (
        <motion.span
          key={i}
          className="bowl-piece"
          style={{ '--x': piece.x, '--y': piece.y, '--r': piece.rotate } as CSSProperties}
          initial={drop ? { y: -240, opacity: 0 } : false}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 210, damping: 17, delay: 0.15 + i * 0.08 }}
        >
          <span className="bowl-piece-body">{piece.body}</span>
        </motion.span>
      ))}
      <svg className="bowl-front" viewBox="0 0 200 108">
        <rect x="66" y="92" width="68" height="16" rx="8" />
        <path d="M6 0h188a6 6 0 0 1 6 6.5C196 60 154 96 100 96S4 60 0 6.5A6 6 0 0 1 6 0Z" />
      </svg>
    </span>
  );
}
