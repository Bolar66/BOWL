import { useState, type CSSProperties } from 'react';
import { LIFT_MS, type Seat } from '../../../../shared/ten';
import { useNumberKeys } from '../../hooks/useNumberKeys';
import { useReached } from '../../hooks/useReached';
import { haptic } from '../../constants/players';
import Avatar from '../Avatar';
import Icon from '../Icon';
import ClockBar from './ClockBar';
import ReportQuestion from './ReportQuestion';
import type { Clock, TriviaPlayer, TriviaView } from './types';

type Table = NonNullable<TriviaView['table']>;

const STATE: Record<Seat['state'], string> = { in: 'plays', safe: 'has stopped', out: 'is out' };

// Ten Bowls: the question, the ten bowls upside down with their answers, and everyone's points at this table. All of it is on
// the screen all the time, also when somebody else is choosing.
export default function TenTable({ table, players, myId, paused, onOpen, onStop }: {
  table: Table; players: TriviaPlayer[]; myId: number; paused: boolean; onOpen: (option: number) => void; onStop: () => void;
}) {
  const { options, opened, move, over, clock, startedAt, turnId } = table;
  const isOpen = useReached(clock.opensAt, paused);
  // The bowl of the latest move is lifted slowly
  const lifting = move && move.option !== null && turnId === null && !over ? move.option : null;
  const lifted = useReached(lifting === null ? null : startedAt + LIFT_MS, false) || lifting === null;
  // Until then the points above stay as they were, and do not tell what is under it
  const [before, setBefore] = useState(table.seats);
  if (lifted && before !== table.seats) setBefore(table.seats);
  const seats = lifted ? table.seats : before;
  const restSeen = useReached(over && startedAt + 300, false);
  // The own choice is seen at once. A new state from the server gives a new clock, and then it is possible to choose again.
  const [sent, setSent] = useState<{ clock: Clock; option: number | null } | null>(null);
  const chosen = sent?.clock === clock ? sent : null;

  const nameOf = (userId: number) => players.find(p => p.userId === userId)?.username ?? 'A player';
  const mySeat = seats.find(s => s.userId === myId);
  const myTurn = turnId === myId && isOpen && !paused && !chosen;
  const found = opened.filter(o => o.right && (lifted || o.option !== lifting)).length;
  const open = (option: number) => { if (myTurn) { haptic(12); setSent({ clock, option }); onOpen(option); } };
  useNumberKeys(options.map((_, i) => (opened.some(o => o.option === i) ? null : () => open(i))), myTurn);

  const points = mySeat?.points ?? 0;
  // What is going on, in the corner below the bowls
  function status(): [string, string] {
    if (over) return [found === table.right ? 'Every one was found!' : `${found} of ${table.right} found`, points > 0 ? `You keep ${points}` : 'No points for you this time'];
    if (move && turnId === null) {
      const mine = move.userId === myId;
      const who = mine ? 'You' : nameOf(move.userId);
      if (move.option === null) return [move.kind === 'slow' ? `${mine ? 'Your' : `${who}’s`} time ran out` : `${who} stop${mine ? '' : 's'}`, move.points > 0 ? `${move.points} points are safe` : 'No points this time'];
      if (!lifted) return [`${who} open${mine ? '' : 's'}…`, options[move.option]!];
      if (move.kind === 'right') return ['Right!', `${mine ? 'You get' : `${who} gets`} ${move.points}`];
      return ['Wrong!', move.points < 0 ? `${mine ? 'You lose' : `${who} loses`} ${-move.points}` : `${mine ? 'You are' : `${who} is`} out`];
    }
    const next = `The next one gives ${table.worth}`;
    if (!isOpen) return [`${table.right} of these are right`, turnId === myId ? 'You start' : `${nameOf(turnId!)} starts`];
    if (turnId === myId) return ['Your turn', next];
    return [`${nameOf(turnId!)}’s turn`, mySeat?.state === 'out' ? 'You are out at this table' : mySeat?.state === 'safe' ? `Your ${points} points are safe` : next];
  }
  const [title, detail] = status();
  const many = seats.length > 3;

  return (
    <section className={`ten ${myTurn ? 'mine' : ''} ${over ? 'over' : ''}`} aria-label="Question">
      {seats.length > 1 && (
        <ol className={`ten-seats ${many ? 'many' : ''}`} aria-label="Points at this table">
          {seats.map(({ userId, points: own, state }) => {
            const player = players.find(p => p.userId === userId);
            return (
              <li key={userId} className={`${userId === myId ? 'me' : ''} ${userId === turnId ? 'turn' : ''} ${state}`}>
                {player && <Avatar player={player} size={many ? 20 : 24} />}
                <b>{state === 'out' ? <Icon name="cross" size={16} /> : own}</b>
                {state === 'safe' && <Icon name="check" size={16} />}
                <span className="sr-only">{userId === myId ? 'You' : nameOf(userId)} {STATE[state]}</span>
              </li>
            );
          })}
        </ol>
      )}
      <div className="ten-panel">
        {turnId !== null && <ClockBar clock={clock} paused={paused} />}
        <header>
          <h2>{table.text}</h2>
          <span className="ten-count"><b>{found}/{table.right}</b> found</span>
        </header>
        <div className="ten-bowls">
          {options.map((option, i) => {
            const bowl = opened.find(o => o.option === i);
            const waits = (i === lifting && !lifted) || (chosen?.option === i && !bowl);
            const seen = !!bowl && !waits;
            const rest = !bowl && restSeen;
            const right = seen ? bowl.right : over?.solution.includes(i);
            const finder = seen && seats.length > 1 ? players.find(p => p.userId === bowl.userId) : undefined;
            return (
              <button
                key={i} type="button" disabled={!myTurn || !!bowl} onClick={() => open(i)} style={{ '--i': i } as CSSProperties}
                className={`ten-bowl ${waits ? 'lifting' : ''} ${seen || rest ? `open ${right ? 'right' : 'wrong'}` : ''} ${rest ? 'rest' : ''}`}
              >
                <span className="ten-plate">{option}</span>
                <span className="ten-lid" aria-hidden="true"><span>{option}</span></span>
                {finder && <span className="ten-finder"><Avatar player={finder} size={20} /></span>}
                {(seen || rest) && <span className="sr-only">{right ? ', right' : ', wrong'}</span>}
              </button>
            );
          })}
        </div>
        <div className="ten-foot">
          {over && restSeen ? (
            <div className="ten-fact"><p>{over.fact}</p><ReportQuestion key={over.id} id={over.id} /></div>
          ) : (
            <>
              <p><b>{title}</b><span>{detail}</span></p>
              {/* With no points there is nothing to save */}
              {turnId === myId && isOpen && points > 0 && (
                <button className="ten-stop" disabled={!myTurn} onClick={() => { setSent({ clock, option: null }); onStop(); }}>Stop and keep {points}</button>
              )}
            </>
          )}
        </div>
      </div>
      <p className="sr-only" aria-live="polite">{lifted ? `${title} ${detail}` : ''}</p>
    </section>
  );
}
