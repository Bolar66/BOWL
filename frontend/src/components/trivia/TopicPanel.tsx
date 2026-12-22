import { useEffect, useState } from 'react';
import type { ChipReason, Topic } from '../../../../shared/trivia';
import { HOT_POT, TOPIC_INFO } from '../../constants/trivia';
import { studioFx } from '../../studio/sound';
import ClockBar from './ClockBar';
import TopicIcon from './TopicIcon';
import type { Clock, Pots, TriviaChips, TriviaHand } from './types';

type Catch = (handler: ((topic: Topic) => void) | null) => void;

interface PanelProps {
  topics: readonly Topic[];
  pots: Pots;
  // Added to every pot that is shown
  extra?: number;
  hidden: TriviaHand['hidden'];
  clock: Clock;
  paused: boolean;
  onTake: (topic: Topic) => void;
  children?: React.ReactNode;
}

// The topics with their pots at the bottom of the picture. Above them is what the player holds.
function Topics({ topics, pots, extra = 0, hidden, clock, paused, onTake, children }: PanelProps) {
  return (
    <div className={`tv-topics ${topics.length === 6 ? 'six' : ''}`}>
      <ClockBar clock={clock} paused={paused} />
      {children}
      {topics.map(topic => {
        const pot = pots[topic] + extra;
        // The player's own secret chips are in the pot, but only they know it
        const own = hidden.filter(h => h.topic === topic).reduce((sum, h) => sum + h.value, 0);
        const { name } = TOPIC_INFO[topic];
        return (
          <button key={topic} className={`tv-topic ${pot >= HOT_POT ? 'hot' : ''}`} onClick={() => onTake(topic)} aria-label={`${name}, pot ${pot}${own ? `, your secret chip ${own}` : ''}`}>
            <span><TopicIcon topic={topic} size={16} />{name}</span>
            <b>{pot}{own > 0 && <em>+{own}</em>}</b>
          </button>
        );
      })}
    </div>
  );
}

// The player's turn to choose. A boost from a streak can be added to the pot first.
export function TopicChoice({ topics, pots, boost, hidden, clock, paused, onPick, setCatch }: Omit<PanelProps, 'onTake' | 'extra' | 'children'> & {
  boost: number; onPick: (topic: Topic, boost: boolean) => void; setCatch: Catch;
}) {
  const [raised, setRaised] = useState(false);
  // A tap on a ball in the studio does the same as a tap on its button
  useEffect(() => {
    setCatch(topic => onPick(topic, raised));
    return () => setCatch(null);
  }, [setCatch, onPick, raised]);
  return (
    <Topics topics={topics} pots={pots} extra={raised ? boost : 0} hidden={hidden} clock={clock} paused={paused} onTake={topic => onPick(topic, raised)}>
      {boost > 0 && (
        <div className="tv-hand">
          <button className="tv-raise" aria-pressed={raised} onClick={() => { if (raised) studioFx.tick(-4); else studioFx.streak(); setRaised(!raised); }}>Boost the pot by {boost}</button>
        </div>
      )}
    </Topics>
  );
}

const WHY: Record<ChipReason, string> = { start: 'You start.', fastest: 'You were the fastest.', last: 'You are last.' };

interface Token { value: number; reason: ChipReason | null }

// The break for the chips: the earned ones go to a pot in the open, and one secret chip may be hidden
export function ChipHand({ chips, hand, myId, paused, onDrop, onDone }: {
  chips: TriviaChips & { clock: Clock }; hand: TriviaHand; myId: number; paused: boolean;
  onDrop: (topic: Topic, value: number, secret: boolean) => void; onDone: () => void;
}) {
  const earned: Token[] = chips.earned.filter(c => c.userId === myId).map(({ value, reason }) => ({ value, reason }));
  const secrets: Token[] = chips.secret && !chips.hid.includes(myId) ? hand.secrets.map(value => ({ value, reason: null })) : [];
  const [secret, setSecret] = useState<number | null>(null);
  const [nudge, setNudge] = useState(0);
  // An earned chip has to be used, so it is in the hand until then
  const held = earned[0] ?? secrets.find(t => t.value === secret) ?? null;

  const take = (topic: Topic) => {
    if (!held) { setNudge(n => n + 1); return; }
    onDrop(topic, held.value, held.reason === null);
    setSecret(null);
  };
  const text = !held ? 'Hide a secret chip in a pot?'
    : held.reason ? `${WHY[held.reason]} Tap a pot to add ${held.value}.`
      : `Tap a pot to hide your ${held.value} in it.`;
  return (
    <Topics topics={chips.topics} pots={chips.pots} hidden={hand.hidden} clock={chips.clock} paused={paused} onTake={take}>
      <div key={nudge} className={`tv-hand chips ${nudge ? 'nudge' : ''}`}>
        <p aria-live="polite">{text}</p>
        {[...earned, ...secrets].map((t, i) => (
          <button
            key={`${t.reason}-${t.value}-${i}`} className={`tv-token ${t.reason ? 'open' : ''}`} aria-pressed={t === held}
            aria-label={`${t.reason ? 'Earned' : 'Secret'} chip ${t.value}`}
            onClick={() => { studioFx.tick(2); setSecret(t.reason || t.value === secret ? null : t.value); }}
          ><span>{t.value}</span></button>
        ))}
        {earned.length === 0 && <button className="tv-done" onClick={onDone}>Skip</button>}
      </div>
    </Topics>
  );
}
