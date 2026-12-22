import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { BALL_STICK, BOOSTS, type AnswerValue, type Topic } from '../../../../shared/trivia';
import type { BubbleData } from '../ChatBubble';
import Icon from '../Icon';
import { ordinal } from '../../constants/trivia';
import { useMedia } from '../../hooks/useMedia';
import type { TriviaSocket } from '../../hooks/useTriviaRoom';
import { QuestionAnswer, StickAnswer } from './answers';
import { answerText } from './answerText';
import Buzzer from './Buzzer';
import ClockBar from './ClockBar';
import FlatShow from './FlatShow';
import Strip from './Strip';
import { ChipHand, TopicChoice } from './TopicPanel';
import type { Desk } from './TriviaStage';
import type { TriviaView } from './types';

// How long the locked answer is seen before the player looks up again
const LOCKED_MS = 800;
const LOW = '(max-height: 520px) and (orientation: landscape)';
const STREAK_LENGTH = 5;

// True from the given time on (performance.now). A pause stops the waiting, and then the time is given again.
function useReached(at: number | null, frozen: boolean): boolean {
  const [reached, setReached] = useState<number | null>(null);
  useEffect(() => {
    if (at === null || frozen) return;
    const timer = setTimeout(() => setReached(at), Math.max(0, at - performance.now()));
    return () => clearTimeout(timer);
  }, [at, frozen]);
  return at !== null && reached === at;
}

interface OnAirProps {
  view: TriviaView;
  myId: number;
  socket: TriviaSocket | null;
  onAnswer: (value: AnswerValue) => void;
  // Without the studio the panels tell everything
  flat: boolean;
  onDesk: (desk: Desk) => void;
  catchRef: React.RefObject<((topic: Topic) => void) | null>;
  bubbles: Record<number, BubbleData>;
  tools: ReactNode;
}

// The game while the show is on: the top bar, and at the bottom the panel where the player answers and chooses. The studio
// is behind them.
export default function OnAir({ view, myId, socket, onAnswer, flat, onDesk, catchRef, bubbles, tools }: OnAirProps) {
  const { room, phase, opening, chips, offer, question, reveal, hand, myAnswer, answered, shown } = view;
  const paused = !!room.paused;
  const low = useMedia(LOW);
  const mine = shown[myId] ?? { score: 0, streak: 0, boost: 0 };
  const alone = room.players.length === 1;

  // ---------- What is asked right now ----------
  const contest = opening && !opening.order && opening.kind !== 'luck' ? opening : null;
  const lookOver = contest ? contest.clock.opensAt + (contest.lookMs ?? 0) : null;
  const opensAt = question ? question.clock.opensAt : lookOver;
  const isOpen = useReached(opensAt, paused);
  // The answer has been seen locked, and the player looks up
  const [lockedAt, setLockedAt] = useState<number | null>(null);
  useEffect(() => {
    if (myAnswer === null || opensAt === null) return;
    const timer = setTimeout(() => setLockedAt(opensAt), contest?.kind === 'buzzer' ? 1100 : LOCKED_MS);
    return () => clearTimeout(timer);
  }, [myAnswer, opensAt, contest?.kind]);
  const asked = isOpen && !paused && (myAnswer === null || lockedAt !== opensAt);
  // The player may look at the studio in the middle of answering
  const [upAt, setUpAt] = useState<number | null>(null);
  const lookingUp = upAt !== null && upAt === opensAt;
  const deskUp = asked && !lookingUp;

  // The last question stays on the panel while it sinks
  const [kept, setKept] = useState(question);
  if (question && question !== kept) setKept(question);
  const peeking = !!contest?.lookMs && !isOpen;

  // ---------- The topics and the chips ----------
  const myEarned = chips?.earned.some(c => c.userId === myId) ?? false;
  const canHide = !!chips?.secret && !chips.hid.includes(myId) && hand.secrets.length > 0;
  const rulesOver = useReached(chips?.clock.opensAt ?? null, paused);
  const dropping = !!chips && rulesOver && !paused && !chips.done.includes(myId) && (myEarned || canHide);
  const choosing = !!offer && !offer.picked && offer.chooserId === myId && !paused;

  const pickTopic = useCallback((topic: Topic, boost: boolean) => socket?.emit('tv:pickTopic', { topic, boost }), [socket]);
  const dropChip = (topic: Topic, value: number, secret: boolean) => socket?.emit('tv:chip', { topic, value, secret });
  const setCatch = useCallback((handler: ((topic: Topic) => void) | null) => { catchRef.current = handler; }, [catchRef]);
  const [chipsLeft, setChipsLeft] = useState<number | null>(null);
  const showHand = dropping && chipsLeft !== chips.index;

  // ---------- How much of the picture is covered ----------
  const deskRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panel = showHand || choosing;
  useLayoutEffect(() => {
    const el = deskUp ? deskRef.current : panel ? panelRef.current : null;
    const measure = () => onDesk({ open: deskUp, covered: !el ? 0 : deskUp && low ? 62 : el.offsetHeight + 8 });
    measure();
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [deskUp, panel, low, onDesk]);

  // ---------- The top bar ----------
  const step = question ?? chips ?? offer;
  const [round, setRound] = useState('');
  const nextRound = step ? `${step.index + 1}/${step.total}` : phase === 'starting' || opening ? '' : round;
  if (nextRound !== round) setRound(nextRound);
  const scores = Object.values(shown).map(s => s.score);
  const place = scores.some(s => s > 0) && !alone ? ordinal(scores.filter(s => s > mine.score).length + 1) : null;
  const myResult = reveal?.results.find(r => r.userId === myId);

  const stake = kept && kept.pot > 0 ? kept : null;
  const stakeHolder = room.players.find(p => p.userId === stake?.chooserId);

  return (
    <div className={`on-air ${flat ? 'flat' : ''} ${panel ? 'choosing' : ''}`}>
      <header className="tv-top">
        <button className="icon-btn" onClick={() => socket?.emit('tv:pause')} aria-label={room.solo ? 'Pause' : 'Pause for everyone'} title={room.solo ? 'Pause' : 'Pause for everyone'}><Icon name="pause" size={22} /></button>
        {round && <span className="tv-chip round"><small>Round</small>{round}</span>}
        <span className="tv-chip points">
          <small>{place ?? 'You'}</small><b key={mine.score}>{mine.score}</b>
          <span className="tv-pips" role="img" aria-label={`Right answers in a row: ${mine.streak}`}>
            {Array.from({ length: STREAK_LENGTH }, (_, i) => <i key={i} className={`${i < mine.streak ? 'on' : ''} ${BOOSTS[i + 1] ? 'gift' : ''}`} />)}
          </span>
          {mine.boost > 0 && <em title="Your boost">+{mine.boost}</em>}
        </span>
        <span className="tv-gap" />
        {tools}
      </header>

      <div className="tv-chats" aria-hidden="true">
        {Object.entries(bubbles).slice(-3).map(([id, bubble]) => {
          const who = room.players.find(p => p.userId === Number(id));
          return who && <p key={bubble.id}><b>{who.userId === myId ? 'You' : who.username}</b> {bubble.text}</p>;
        })}
      </div>

      {flat && <FlatShow key={phase} view={view} myId={myId} peeking={peeking} />}

      <div className={`tv-desk ${deskUp ? 'up' : ''}`} ref={deskRef} inert={!deskUp}>
        {!flat && !contest && <button className="tv-look-up" onClick={() => setUpAt(opensAt)}>Look at the studio</button>}
        {!alone && !contest && <Strip players={room.players} shown={shown} answered={answered} myId={myId} />}
        {contest ? (
          <section className={`tv-panel ${myAnswer !== null ? 'locked' : ''}`} aria-label="Who starts?">
            {contest.kind === 'buzzer' ? <Buzzer key={contest.clock.opensAt} green={contest.green} answer={myAnswer as number | null} onPress={onAnswer} /> : (
              <>
                <div className="tv-watch"><ClockBar clock={{ ...contest.clock, timeMs: contest.clock.timeMs - contest.lookMs! }} paused={paused} /></div>
                <h2>How many balls were in the bowl?</h2>
                <StickAnswer stick={{ ...BALL_STICK, step: 1 }} label="Your guess" locked={myAnswer as number | null} onAnswer={onAnswer} clock={contest.clock} paused={paused} />
              </>
            )}
          </section>
        ) : kept && (
          <section className={`tv-panel kind-${kept.kind} ${myAnswer !== null ? 'locked' : ''}`} aria-label="Question">
            <div className="tv-watch">
              <ClockBar clock={kept.clock} paused={paused} />
              {stake && (
                <span className={`tv-stake ${stake.chooserId === myId ? 'mine' : ''}`}>
                  {stake.chooserId === myId ? 'Your pot' : stakeHolder ? `${stakeHolder.username}’s pot` : 'Pot'} {stake.pot}
                </span>
              )}
            </div>
            <h2>{kept.text}</h2>
            <QuestionAnswer key={kept.index} question={kept} myAnswer={myAnswer} onAnswer={onAnswer} paused={paused} />
          </section>
        )}
      </div>
      {asked && lookingUp && <button className="tv-look" onClick={() => setUpAt(null)}>Back to the desk</button>}

      {panel && (
        <div className="tv-choice" ref={panelRef}>
          {showHand ? (
            <ChipHand key={chips.index} chips={chips} hand={hand} myId={myId} paused={paused} onDrop={dropChip} onDone={() => { setChipsLeft(chips.index); socket?.emit('tv:chipsDone'); }} />
          ) : offer && (
            <TopicChoice key={offer.index} topics={offer.topics} pots={offer.pots} boost={mine.boost} hidden={hand.hidden} clock={offer.clock} paused={paused} onPick={pickTopic} setCatch={setCatch} />
          )}
        </div>
      )}

      {/* The big screen is a picture, so its result is told in words, too */}
      <p className="sr-only" aria-live="polite">
        {question && !isOpen ? question.text : ''}
        {reveal && myResult ? `The right answer: ${answerText(reveal, reveal.solution)}. You get ${myResult.points} points${myResult.pot ? ` and ${myResult.pot} from the pot` : ''}.` : ''}
      </p>
    </div>
  );
}
