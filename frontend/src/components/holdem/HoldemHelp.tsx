import { useEffect, useRef } from 'react';
import { handName, strengthOf } from '../../../../shared/poker';
import { HANDS, ROLES, ROLES_MOVE, type Term } from '../../cards/coach';
import Icon from '../Icon';
import { ChoiceSwitches } from './Choices';
import Minis from './Minis';
import Puck from './Puck';
import type { HoldemRoom } from './types';
import { termOf } from './words';

const WORDS = [
  ['Check', 'You stay in and pay nothing. Possible when nobody has bet.'],
  ['Call', 'You pay the same as the others and stay in.'],
  ['Bet, raise', 'You ask for more. The others pay the same or give up.'],
  ['Fold', 'You give up this hand. What you have paid stays in the pot.'],
  ['All in', 'You bet all your chips. You cannot be asked for more.'],
] as const;

// A quick look at the order of the hands and the words of the game, while the game goes on. asked: the hand that the player
// wanted to know more about.
export default function HoldemHelp({ room: { game, mine }, myId, asked, onClose }: { room: HoldemRoom; myId: number; asked?: Term; onClose: () => void }) {
  const own = game && mine && mine.cards.length === 2 && game.in.includes(myId) && game.shared.length > 0 ? termOf(handName(strengthOf([...mine.cards, ...game.shared]))) : null;
  const wanted = useRef<HTMLLIElement>(null);
  useEffect(() => { wanted.current?.scrollIntoView({ block: 'nearest' }); }, [asked]);
  return (
    <section className="ft-help he-help" aria-label="Hands and words">
      <button className="ft-help-close" onClick={onClose} aria-label="Close"><Icon name="cross" size={20} /></button>
      <div className="ft-help-hands">
        <h2>Hands, the best first</h2>
        <ol>
          {HANDS.map(({ term, about, cards, core }) => (
            <li key={term} ref={term === asked ? wanted : undefined} className={`${term === own ? 'mine' : ''} ${term === asked ? 'asked' : ''}`}>
              <span>{term[0]!.toUpperCase()}{term.slice(1)}{term === own && <span className="sr-only">, your hand now</span>}{term === asked && <small>{about}</small>}</span>
              <Minis cards={cards} core={core} />
            </li>
          ))}
        </ol>
      </div>
      <div className="ft-help-tricks">
        <ChoiceSwitches />
        <h2>Words</h2>
        <dl>{WORDS.map(([word, text]) => <div key={word}><dt>{word}</dt><dd>{text}</dd></div>)}</dl>
        <h2>The three markers</h2>
        <ul className="he-roles">{ROLES.map(({ role, name, about }) => <li key={role}><Puck role={role} quiet /><span><b>{name}</b> {about}</span></li>)}</ul>
        <p>{ROLES_MOVE}</p>
      </div>
    </section>
  );
}
