import type { Ref } from 'react';
import { cardsOfHand, handName, strengthOf } from '../../../../shared/poker';
import { paidBlind, PARTS, percent, type Hint, type Part, type Term } from '../../cards/coach';
import { playerIn } from '../cards/types';
import type { HoldemRoom } from './types';
import { isShowing, ownHand } from './words';

const Word = ({ term, onAsk }: { term: Term; onAsk: (term: Term) => void }) => (
  term === 'hand' ? <>hand</> : <button className="he-term" onClick={() => onAsk(term)}>{term}</button>
);
const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);

// How the hand ended, seen from the own cards
function ending({ game, mine }: HoldemRoom, myId: number, nameOf: (id: number) => string): string {
  const first = game!.wins[0];
  if (!first) return 'The best hand wins the pot.';
  if (first.name === null) return first.by === myId ? 'Everybody else folded, so you win without showing your cards.' : `Everybody else folded, so ${nameOf(first.by)} wins without showing.`;
  if (game!.wins.some(win => win.by === myId)) {
    const used = cardsOfHand([...mine!.cards, ...game!.shared]).filter(card => mine!.cards.includes(card)).length;
    return used === 0 ? 'The shared cards made the hand, and your other cards were good enough.' : `It uses ${used === 2 ? 'both of your cards' : 'one of your cards'}, and nobody had better.`;
  }
  const same = first.name === handName(strengthOf([...mine!.cards, ...game!.shared]));
  return `${nameOf(first.by)} had ${first.name[0]!.toLowerCase()}${first.name.slice(1)}${same ? ' too, with a higher card beside it' : ', which beats it'}.`;
}

// The speech bubble of the bowl: where the hand is going, what the player has, what could still come, and what would be sensible
export default function HintTip({ ref, room, myId, part, hint, onAsk }: { ref: Ref<HTMLElement>; room: HoldemRoom; myId: number; part: Part; hint: Hint; onAsk: (term: Term) => void }) {
  const { game, mine, phase } = room;
  const { name, about } = PARTS.find(p => p.part === part)!;
  const blind = game!.shared.length > 0 ? null : game!.big === myId ? 'big' : game!.small === myId ? 'small' : null;
  const [before, word, after] = hint.next;
  return (
    <section ref={ref} id="he-tip" className="he-tip" aria-label="Hint from the bowl">
      <ol className="he-steps">{PARTS.map(p => <li key={p.part} aria-current={p.part === part ? 'step' : undefined}>{p.name}</li>)}</ol>
      {isShowing(phase) ? (
        <>
          <div className="he-have"><b>{ownHand(mine!.cards, game!.shared)}</b></div>
          <p>{ending(room, myId, id => playerIn(room, id).username)}</p>
        </>
      ) : (
        <>
          <div className="he-have"><b>{hint.name}</b><span>{percent(hint.chance)}% to win</span></div>
          <p>{before}{word && <Word term={word} onAsk={onAsk} />}{after}</p>
          <p className="do">
            {mine!.can ? <><b>{capital(hint.move)}</b> {hint.why}</>
              : blind ? paidBlind(blind, Math.min(game!.blinds[blind], game!.bets[myId] || game!.blinds[blind]))
                : <><b>{name}</b> {about}</>}
          </p>
        </>
      )}
    </section>
  );
}
