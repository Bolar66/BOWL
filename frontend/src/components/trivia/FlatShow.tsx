import { useState } from 'react';
import Avatar from '../Avatar';
import { openingText } from '../../studio/story';
import { listNames, ordinal, SHOW_NAME, TOPIC_INFO } from '../../constants/trivia';
import { answerText } from './answerText';
import Strip from './Strip';
import TopicIcon from './TopicIcon';
import type { AnsweredQuestion, TriviaView } from './types';

// The balls to count, scattered in the bowl
function Balls({ count }: { count: number }) {
  const [places] = useState(() => Array.from({ length: count }, (_, i) => {
    const a = i * 2.4;
    const r = 42 * Math.sqrt((i + 0.5) / count);
    return { left: `${50 + Math.cos(a) * r}%`, top: `${50 + Math.sin(a) * r}%` };
  }));
  return <div className="flat-balls" aria-hidden="true">{places.map((style, i) => <i key={i} style={style} />)}</div>;
}

const POT_TEXT: Record<AnsweredQuestion['pot']['outcome'], string> = {
  won: 'wins the pot', stolen: 'steals the pot', kept: 'Nobody knew. The pot stays and keeps growing.', lost: 'The bowl keeps the pot.',
};

// The game without the studio, for devices that cannot show 3D graphics: the same things in words
export default function FlatShow({ view, myId, peeking }: { view: TriviaView; myId: number; peeking: boolean }) {
  const { phase, room, opening, chips, offer, question, reveal, table, over } = view;
  const scores = room.players.length > 1 && <Strip players={room.players} shown={view.shown} answered={[]} myId={myId} />;
  const story = view.starting?.story;
  const nameFor = (userId: number) => (userId === myId ? null : nameOf(userId));
  const nameOf = (userId: number | null) => (userId === myId ? 'You' : room.players.find(p => p.userId === userId)?.username ?? 'The bowl');

  if (opening?.order) {
    return (
      <div className="flat-show">
        <h2>{nameOf(opening.order[0]?.userId ?? null)} start{opening.order[0]?.userId === myId ? '' : 's'}!</h2>
        <ol className="flat-list">{opening.order.map(({ userId, value }) => (
          <li key={userId}><span>{nameOf(userId)}</span>{value !== null && <b>{opening.kind === 'buzzer' ? (value < 0 ? 'too early' : `${Math.round(value)} ms`) : value}</b>}</li>
        ))}</ol>
        {opening.kind === 'guess' && <p>There were {opening.balls} balls in the bowl.</p>}
      </div>
    );
  }
  if (opening) {
    return (
      <div className="flat-show">
        <h2>{opening.kind === 'guess' ? 'Count the balls!' : opening.kind === 'buzzer' ? 'Wait for green!' : 'Who starts? The bowl draws a name…'}</h2>
        {peeking && opening.balls !== null && <Balls count={opening.balls} />}
      </div>
    );
  }
  if (chips) return <div className="flat-show"><h2>Time for chips</h2><p>Earned chips go to a pot where everyone sees. Secret chips show themselves when somebody wins the pot.</p>{scores}</div>;
  if (offer) {
    const { picked } = offer;
    return <div className="flat-show"><h2>{picked ? <><TopicIcon topic={picked} size={44} />{TOPIC_INFO[picked].name}, pot {offer.pots[picked]}</> : offer.chooserId === myId ? 'Choose a topic' : `${nameOf(offer.chooserId)} is choosing a topic`}</h2>{scores}</div>;
  }
  if (question) return <div className="flat-show"><h2>{question.text}</h2></div>;
  // The panel tells everything
  if (table) return <div className="flat-show">{scores}</div>;
  if (reveal) {
    const takers = reveal.results.filter(r => r.pot > 0);
    return (
      <div className="flat-show">
        <h2>{reveal.text}</h2>
        <p className="flat-answer">{answerText(reveal, reveal.solution)}</p>
        {reveal.fact && <p className="tv-flat-fact">{reveal.fact}</p>}
        <ul className="flat-list">{reveal.results.map(r => (
          <li key={r.userId}><span>{nameOf(r.userId)}: {answerText(reveal, r.value)}</span><b>+{r.points}</b></li>
        ))}</ul>
        {(reveal.pot.size > 0 || takers.length > 0) && <p>{takers.length > 0 ? `${listNames(takers.map(t => nameOf(t.userId)))} ${POT_TEXT[reveal.pot.outcome]}: +${takers[0]!.pot}` : POT_TEXT[reveal.pot.outcome]}</p>}
      </div>
    );
  }
  if (over) return <div className="flat-show"><h2>{over.standings.length > 1 ? listNames(over.standings.filter(s => s.placement === 1).map(s => nameOf(s.userId))) : `${over.standings[0]?.score ?? 0} points`}</h2><p>{over.standings.length > 1 ? `${ordinal(1)} place!` : 'Good night!'}</p></div>;
  return (
    <div className="flat-show">
      <h2>{SHOW_NAME}</h2>
      {phase === 'starting' && <div className="flat-faces">{room.players.map(p => <Avatar key={p.userId} player={p} size={56} />)}</div>}
      {story && <p>{openingText(story, nameFor)}</p>}
    </div>
  );
}
