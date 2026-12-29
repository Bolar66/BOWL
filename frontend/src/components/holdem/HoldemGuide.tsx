import type { CSSProperties, ReactNode } from 'react';
import { HANDS, ROLES } from '../../cards/coach';
import PlayingCard from '../cards/PlayingCard';
import GuidePages, { type GuidePage } from '../GuidePages';
import Minis from './Minis';
import Puck from './Puck';

const Cards = ({ cards, small = false, children }: { cards: readonly (string | undefined)[]; small?: boolean; children?: ReactNode }) => (
  <div className={`lc-guide-cards ${small ? 'small' : ''}`}>
    {cards.map((card, i) => <span key={i} style={{ '--i': i - (cards.length - 1) / 2 } as CSSProperties}><PlayingCard card={card} /></span>)}
    {children}
  </div>
);
const say = (text: string) => <p className="lc-guide-say lime">{text}</p>;

const PAGES: GuidePage[] = [
  {
    art: <Cards cards={['Kh', 'Qh']} />,
    title: 'Two cards of your own',
    text: 'Only you see them. They make a hand together with the five cards on the table, which everybody can use.',
  },
  {
    art: <div className="he-guide-roles">{ROLES.map(({ role, name }) => <span key={role}><Puck role={role} quiet /><b>{name}</b></span>)}</div>,
    title: 'The blinds pay first',
    text: 'Two players pay a small bet before the cards. The three markers go around the table, one seat after every hand.',
  },
  {
    art: <div className="he-guide-moves"><span>Fold</span><span>Call<small>40</small></span><span className="main">Raise</span></div>,
    title: 'Pay, ask for more or give up',
    text: 'Call pays the same as the others. Raise asks them for more. Fold gives up the hand. When nobody has bet, you can check for free.',
  },
  {
    art: <Cards small cards={['Qs', '7h', '2h', '9d', 'Ah']} />,
    title: 'Three, one and one',
    text: 'The shared cards are opened in three parts: the flop, the turn and the river. There is a round of bets after each.',
  },
  {
    art: <Cards small cards={['Kh', 'Qh', 'Ah', '7h', '2h']}>{say('Flush')}</Cards>,
    title: 'The best five win',
    text: 'At the end the best five cards of seven win the pot. If everybody else folds, you win without showing.',
  },
];

// How Texas hold'em is played
export default function HoldemGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <GuidePages className="lc-guide he-guide" open={open} pages={PAGES} onClose={onClose} />;
}

// The same in the pause menu: the order of the hands first, and then the rules
export const HoldemRules = () => (
  <>
    <ol className="he-order">{HANDS.map(({ term, cards, core }) => <li key={term}><span>{term[0]!.toUpperCase()}{term.slice(1)}</span><Minis cards={cards} core={core} /></li>)}</ol>
    <ul className="table-rules lc-rules">
      {PAGES.map(({ title, text }) => <li key={title}><b>{title}</b> {text}</li>)}
      <li><b>A raise</b> It must be at least as big as the last one. Whoever is all in stays in the hand, and wins from each player at most as much as they paid themself.</li>
      <li><b>Equal hands</b> They share the pot. The highest cards beside a pair decide, but the suits never do.</li>
    </ul>
  </>
);
