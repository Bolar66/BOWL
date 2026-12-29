import { SUITS } from '../../cards/suits';

// Small cards in a row for the lists of hands. The first core of them make the hand, and the others only fill it up.
export default function Minis({ cards, core }: { cards: readonly string[]; core: number }) {
  return (
    <span className="ft-small" aria-hidden="true">
      {cards.map((card, i) => (
        <span key={card} className={`${/[hd]$/.test(card) ? 'red' : ''} ${i < core ? '' : 'rest'}`}>
          {card[0] === 'T' ? '10' : card[0]}<svg viewBox="0 0 24 24"><path d={SUITS[card[1]!]} /></svg>
        </span>
      ))}
    </span>
  );
}
