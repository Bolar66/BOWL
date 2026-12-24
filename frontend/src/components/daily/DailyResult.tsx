import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DAILY_TASKS, rightOnes, shareDaily, type Daily } from '../../../../shared/daily';
import { resultWords, untilText } from '../../constants/daily';
import Avatar from '../Avatar';
import Modal from '../Modal';
import { Ball } from './DailyBowl';
import DailyReveal from './DailyReveal';

const COPIED_MS = 1800;

// The end of the day: the result, sharing it, and how the friends did
export default function DailyResult({ daily, onNextDay }: { daily: Daily; onNextDay: () => void }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toCopy, setToCopy] = useState<string | null>(null);
  const [endsAt] = useState(() => performance.now() + daily.nextInMs);
  const [left, setLeft] = useState(daily.nextInMs);
  const credits = daily.answers.map(a => a.credit);
  const right = rightOnes(credits);
  const others = daily.friends?.filter(f => !f.isMe) ?? [];

  useEffect(() => {
    const timer = setInterval(() => {
      const ms = endsAt - performance.now();
      if (ms <= 0) { clearInterval(timer); onNextDay(); return; }
      setLeft(ms);
    }, 5_000);
    return () => clearInterval(timer);
  }, [endsAt, onNextDay]);

  async function share() {
    const text = shareDaily(daily.day, credits, `${window.location.origin}/daily`);
    // Cancelling the share is not an error
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) { await navigator.share({ text }).catch(() => {}); return; }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      setToCopy(text);
    }
  }

  return (
    <section className="daily-result">
      <h1>{resultWords(right)}</h1>
      <p className="daily-sum"><b>{right} of {DAILY_TASKS} right</b>{daily.streak > 1 && <span>{daily.streak} days in a row</span>}</p>

      {others.length > 0 ? (
        <ul className="daily-friends" aria-label="Friends today">
          {daily.friends!.map(f => (
            <li key={f.userId} className={f.isMe ? 'me' : ''}>
              <Avatar player={f} size={34} />
              <span className="daily-name">{f.isMe ? 'You' : f.username}</span>
              <span className="daily-marks" role="img" aria-label={`${rightOnes(f.credits)} of ${DAILY_TASKS} right`}>{f.credits.map((c, i) => <Ball key={i} credit={c} />)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="daily-alone">Friends who finish today show up here. <Link to="/friends">Add a friend</Link></p>}

      <div className="daily-actions">
        <button className="btn btn-primary btn-block btn-lg" onClick={share}>{copied ? 'Copied' : 'Share the result'}</button>
        {toCopy && <textarea className="daily-copy" readOnly rows={3} value={toCopy} aria-label="Result to copy" onFocus={e => e.currentTarget.select()} />}
        <button className="btn btn-ghost btn-block" onClick={() => setOpen(true)}>Look at the answers</button>
        <p className="daily-next">The next bowl comes in {untilText(left)}</p>
      </div>

      <Modal open={open} label="The answers of today" onBackdrop={() => setOpen(false)}>
        <h2 className="sheet-title">The answers of today</h2>
        <ol className="daily-all">
          {daily.tasks.map((task, i) => (
            <li key={i}>
              {task.image && <img src={task.image} alt="" />}
              <h3>{task.text}</h3>
              <DailyReveal task={task} answer={daily.answers[i]!} />
            </li>
          ))}
        </ol>
        <button className="btn btn-secondary btn-block" onClick={() => setOpen(false)}>Close</button>
      </Modal>
    </section>
  );
}
