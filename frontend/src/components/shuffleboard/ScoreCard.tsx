import { useEffect, useRef } from 'react';
import { WEIGHTS, type Team } from '../../../../shared/shuffleboard';
import type { HudState } from '../../table/hud';
import { sound } from '../../table/sound';
import Avatar, { type AvatarData } from '../Avatar';
import ChatBubble, { type BubbleData } from '../ChatBubble';
import type { TurnTime } from './types';

const HURRY_FROM = 5;

// The time of the turn runs out from the card of the player. The last seconds of the own turn are heard as well.
function TurnBar({ time, mine, frozen, onTimeUp }: { time: TurnTime; mine: boolean; frozen: boolean; onTimeUp: () => void }) {
  const bar = useRef<HTMLElement>(null);
  const timeUp = useRef(onTimeUp);
  useEffect(() => { timeUp.current = onTimeUp; });
  useEffect(() => {
    const left = Math.max(0, time.endsAt - performance.now());
    const run = bar.current?.animate?.([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: time.timeMs, fill: 'both' });
    if (run) run.currentTime = time.timeMs - left;
    if (frozen) run?.pause();
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (mine && !frozen) {
      for (let s = HURRY_FROM; s > 0; s--) if (left > s * 1000) timers.push(setTimeout(() => sound.hurry(s), left - s * 1000));
      timers.push(setTimeout(() => timeUp.current(), left));
    }
    return () => { run?.cancel(); timers.forEach(clearTimeout); };
  }, [time, mine, frozen]);
  return <span className="turn-time" aria-hidden="true"><i ref={bar} /></span>;
}

// One side at the top of the table: who it is, the score and the weights that are left
export default function ScoreCard({ team, player, name, hud, bubble, away, time, mine, frozen, onTimeUp }: {
  team: Team; player: AvatarData; name: string; hud: HudState; bubble: BubbleData | null;
  // The player has lost the connection or left
  away: boolean;
  time: TurnTime | null; mine: boolean; frozen: boolean; onTimeUp: () => void;
}) {
  const left = hud.left[team];
  const mood = hud.moods[team];
  const words = mine ? null : hud.words;
  return (
    <div className={`score-card team-${team} ${hud.turn === team ? 'turn' : ''} ${away ? 'away' : ''}`}>
      <span className="score-who">
        <span key={mood?.id} className={`score-face ${mood?.mood ?? ''}`}><Avatar player={player} size={24} /></span>
        <span className="score-name">{name}</span>
      </span>
      <b className="score-points" data-score={team}>{hud.score[team]}</b>
      <span className="score-left" role="img" aria-label={`${left} ${left === 1 ? 'weight' : 'weights'} left`}>
        {Array.from({ length: WEIGHTS }, (_, i) => <i key={i} className={i >= left ? 'gone' : ''} />)}
      </span>
      {time && hud.turn === team && <TurnBar time={time} mine={mine} frozen={frozen} onTimeUp={onTimeUp} />}
      {words && <q key={words.id} className="score-says" role="status">{words.text}</q>}
      <span className="score-bubble"><ChatBubble bubble={bubble} side={mine ? 'left' : 'right'} /></span>
    </div>
  );
}
