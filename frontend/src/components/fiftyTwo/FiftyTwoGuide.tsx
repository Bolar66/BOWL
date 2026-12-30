import type { CSSProperties, ReactNode } from 'react';
import GuidePages, { type GuidePage } from '../GuidePages';
import PlayingCard from '../cards/PlayingCard';
import { PointsTable } from './FiftyTwoLobby';

const Cards = ({ cards, small = false, up = [], children }: { cards: readonly (string | undefined)[]; small?: boolean; up?: readonly number[]; children?: ReactNode }) => (
  <div className={`lc-guide-cards ${small ? 'small ft-five' : ''}`}>
    {cards.map((card, i) => <span key={i} className={up.includes(i) ? 'up' : ''} style={{ '--i': i - (cards.length - 1) / 2 } as CSSProperties}><PlayingCard card={card} /></span>)}
    {children}
  </div>
);

const PAGES: GuidePage[] = [
  {
    art: <Cards small cards={['Kh', 'Kd', 'Ks', '8c', '8h']} />,
    title: 'First to 52 points',
    text: 'Everybody gets five cards. The same cards are played for points three times: two rounds of poker and a round of tricks.',
  },
  {
    art: <Cards small cards={['Qh', 'Qs', '9d', '6c', '2s']} up={[2, 3, 4]} />,
    title: 'Change your cards',
    text: 'Before each round you may change some of them. The more players there are, the fewer you may change.',
  },
  {
    art: <Cards cards={[undefined, undefined]}><p className="lc-guide-say">Pair</p></Cards>,
    title: 'Tell your hand',
    text: 'In turns, everybody tells their hand without showing it. The best one gets the points. Stay silent if you want to hide it: then you get no points, but nobody knows.',
  },
  {
    art: <Cards cards={['9s', 'Js', '4s']} />,
    title: 'Five tricks',
    text: 'Follow the suit of the first card if you can. The highest card of that suit takes the trick. Only the last trick counts: 5 points.',
  },
  {
    art: <Cards small cards={['Ah', 'Jh', '9h', '6h', '3h']}><p className="lc-guide-say lime">5 points</p></Cards>,
    title: 'Best hand at the end',
    text: 'After the tricks all hands are open, and the best one gets its points once more. Then the next player deals.',
  },
  {
    art: <Cards small cards={['Th', 'Jh', 'Qh', 'Kh', 'Ah']}><p className="lc-guide-say lime">52!</p></Cards>,
    title: 'Straight flush',
    text: 'Five in a row in one suit is worth 52 points and wins the whole game at once.',
  },
];

// How 52 is played, with its real cards
export default function FiftyTwoGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <GuidePages className="lc-guide ft-guide" open={open} pages={PAGES} onClose={onClose} />;
}

// The same in the pause menu: the points first, and then the rules
export const FiftyTwoRules = () => (
  <>
    <PointsTable />
    <ul className="table-rules lc-rules">
      {PAGES.map(({ title, text }) => <li key={title}><b>{title}</b> {text}</li>)}
      <li><b>Running out of time</b> The cards that you have picked by then are changed.</li>
      <li><b>Equal hands</b> The bigger pair, three or straight wins, and then the other cards. Between two flushes the order is hearts, diamonds, clubs, spades.</li>
      <li><b>Breaking a hand up</b> If the winner of a round changes cards of that hand, the others are told.</li>
    </ul>
  </>
);
