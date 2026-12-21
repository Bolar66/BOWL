import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import Avatar from '../Avatar';
import Icon from '../Icon';
import { flagFx } from '../../constants/sound';
import type { AnswerMark, FlagQuestion } from './types';
import { useQuestionProgress } from './useQuestionProgress';

// A GeoGuessr-style timer: the time runs to the end for everyone, and the profile pictures of those who have
// answered stay on the bar where they answered. In the last three seconds the bar pulses and a heart beats.
export default function TimerBar({ question, stopped, marks, myUserId, nextInMs }: { question: FlagQuestion; stopped: boolean; marks: AnswerMark[]; myUserId?: number; nextInMs?: number }) {
  const bar = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const seconds = useRef<HTMLSpanElement>(null);
  const lastBeat = useRef<number | null>(null);
  useQuestionProgress(question, stopped, (p, remainingMs) => {
    if (!fill.current || !bar.current || !seconds.current) return;
    fill.current.style.transform = `scaleX(${1 - p})`;
    const left = Math.ceil(remainingMs / 1000);
    seconds.current.textContent = String(left);
    const urgent = !stopped && left <= 3 && remainingMs > 0;
    const level = p > 0.7 ? 'low' : p > 0.45 ? 'mid' : '';
    fill.current.dataset.level = level;
    bar.current.classList.toggle('urgent', urgent);
    bar.current.closest('.flag-room')?.classList.toggle('urgent', urgent);
    if (urgent && lastBeat.current !== left) {
      lastBeat.current = left;
      flagFx.heartbeat(left === 1);
    }
  });
  // A pause or a reveal removes the effect of hurry
  useEffect(() => {
    if (stopped) document.querySelector('.flag-room')?.classList.remove('urgent');
  }, [stopped]);
  // During the reveal the bar goes on emptying in the same direction in grey, from where it stopped, until
  // the next flag comes. The old time is not left on the screen and the bar does not wind back.
  useEffect(() => {
    if (!nextInMs || !fill.current || !seconds.current) return;
    const el = fill.current;
    const from = Number(/scaleX\(([\d.]+)\)/.exec(el.style.transform)?.[1] ?? 1);
    const start = performance.now();
    seconds.current.textContent = '';
    el.dataset.level = 'next';
    let frame = 0;
    const tick = () => {
      const p = Math.min(1, (performance.now() - start) / nextInMs);
      el.style.transform = `scaleX(${(from * (1 - p)).toFixed(4)})`;
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [nextInMs]);
  return (
    <div className={`flag-timer-wrap ${nextInMs ? 'is-next' : ''}`}>
      <div ref={bar} className="flag-timer" aria-hidden="true">
        <div ref={fill} className="flag-timer-fill" />
        {marks.map(m => (
          <motion.span
            key={m.player.userId}
            className={`timer-mark ${m.player.userId === myUserId ? 'me' : ''}`}
            style={{ left: `${Math.max(0, Math.min(1, 1 - m.elapsedMs / question.timeMs)) * 100}%` }}
            initial={{ scale: 0, y: -6 }}
            animate={{ scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 600, damping: 20 }}
            title={`${m.player.username}: ${(m.elapsedMs / 1000).toFixed(1)} s`}
          >
            <Avatar player={m.player} size={26} />
          </motion.span>
        ))}
      </div>
      {/* The place of the number stays the same size at the reveal, so that the bar does not change length */}
      <span className="flag-timer-slot" aria-hidden="true">
        <span ref={seconds} className="flag-timer-seconds">{Math.ceil(question.remainingMs / 1000)}</span>
        {nextInMs ? <Icon name="next" size={22} /> : null}
      </span>
    </div>
  );
}
