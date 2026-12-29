import { KIND_NAMES, kindOfHand, POINTS, TRICK_POINTS } from '../../../../shared/fiftyTwo';
import { SUITS } from '../../cards/suits';
import Icon from '../Icon';
import type { FiftyTwoRoom } from './types';
import { wholeHand } from './words';

// An example of every hand: first the cards that make it, and then the ones that only fill it up
const EXAMPLES: readonly (readonly [string, string])[] = [
  ['Kh Kd', '9s 5c 2h'], ['Qs Qd 8h 8c', '4s'], ['7h 7s 7c', 'Jd 2s'], ['5c 6h 7d 8s 9c', ''], ['Ah Jh 8h 5h 3h', ''], ['Th Ts Td 4c 4h', ''], ['9h 9s 9d 9c', 'Ks'], ['8s 9s Ts Js Qs', ''],
];
const cardsOf = (text: string) => text.split(' ').filter(Boolean);

const Small = ({ card, rest = false }: { card: string; rest?: boolean }) => (
  <span className={`${/[hd]$/.test(card) ? 'red' : ''} ${rest ? 'rest' : ''}`}>
    {card[0] === 'T' ? '10' : card[0]}<svg viewBox="0 0 24 24"><path d={SUITS[card[1]!]} /></svg>
  </span>
);

// A quick look at the hands and the tricks in the middle of a game. Nothing stops, and the own cards can be used beside it.
export default function FiftyTwoHelp({ room: { phase, game, mine }, myId, onClose }: { room: FiftyTwoRoom; myId: number; onClose: () => void }) {
  const own = game && mine && (phase === 'swap' || phase === 'call' || phase === 'trick') ? kindOfHand(wholeHand(game, mine, myId)) : 0;
  return (
    <section className={`ft-help ${phase === 'trick' ? 'tricks-first' : ''}`} aria-label="Hands and tricks">
      <button className="ft-help-close" onClick={onClose} aria-label="Close"><Icon name="cross" size={20} /></button>
      <div className="ft-help-hands">
        <h2>Hands</h2>
        <ol>
          {EXAMPLES.map(([makes, rest], i) => {
            const kind = i + 1;
            return (
              <li key={kind} className={kind === own ? 'mine' : ''}>
                <span>{KIND_NAMES[kind]}{kind === own && <span className="sr-only">, your hand now</span>}</span>
                <span className="ft-small" aria-hidden="true">{cardsOf(makes).map(card => <Small key={card} card={card} />)}{cardsOf(rest).map(card => <Small key={card} card={card} rest />)}</span>
                <b>{POINTS[kind]}<span className="sr-only"> {POINTS[kind] === 1 ? 'point' : 'points'}</span></b>
              </li>
            );
          })}
        </ol>
        <p>If two have the same hand, the higher cards win. Flushes go hearts, diamonds, clubs, spades.</p>
      </div>
      <div className="ft-help-tricks">
        <h2>Tricks</h2>
        <ul>
          <li>Follow the suit of the first card if you can</li>
          <li>The highest card of that suit takes the trick, and its player leads the next one</li>
          <li>Only the last trick counts: <b>{TRICK_POINTS} points</b></li>
        </ul>
      </div>
    </section>
  );
}
