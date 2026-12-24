import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DAILY_TASKS, dateText, kindOfQuestion, rightOnes, type Daily as DailyData } from '../../../shared/daily';
import type { AnswerValue } from '../../../shared/trivia';
import { answerDaily, getDaily } from '../api/daily';
import { AuthError } from '../api/request';
import AudioSettingsSheet from '../components/AudioSettings';
import DailyBowl from '../components/daily/DailyBowl';
import DailyResult from '../components/daily/DailyResult';
import DailyReveal from '../components/daily/DailyReveal';
import Icon from '../components/Icon';
import RoomTools from '../components/RoomTools';
import { QuestionAnswer } from '../components/trivia/answers';
import { DAILY_NAME, rememberDaily, today } from '../constants/daily';
import { sfx } from '../constants/sound';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/usePageTitle';
import './Room.css';
import './Trivia.css';
import './Daily.css';

// There is no hurry in the Daily Bowl, so the clock of the answers never runs
const NO_CLOCK = { opensAt: 0, endsAt: 0, timeMs: 0 };

// The Daily Bowl: five tasks, the same for everyone on the same day, and one try at each
export default function Daily() {
  const { token, user, logout } = useAuth();
  const myId = user?.id;
  const navigate = useNavigate();
  const [daily, setDaily] = useState<DailyData | null>(null);
  // The task whose answer is being looked at
  const [shown, setShown] = useState<number | null>(null);
  const [sent, setSent] = useState<AnswerValue | null>(null);
  const [error, setError] = useState('');
  const [audioOpen, setAudioOpen] = useState(false);
  const top = useRef<HTMLHeadingElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  usePageTitle(DAILY_NAME);

  const failed = useCallback((err: unknown) => {
    if (err instanceof AuthError) { logout(); return; }
    setError(err instanceof Error ? err.message : 'Something went wrong');
  }, [logout]);

  const load = useCallback(() => {
    if (!token) return;
    getDaily(token).then(data => {
      setError('');
      if (myId && data.answers.length === DAILY_TASKS) rememberDaily(myId, data.day, data.answers.map(a => a.credit));
      setDaily(data);
    }).catch(failed);
  }, [token, myId, failed]);
  useEffect(load, [load]);
  // The answer buttons have gone, so the keyboard goes on from the next step
  useEffect(() => { if (shown !== null) next.current?.focus({ preventScroll: true }); }, [shown]);

  async function answer(value: AnswerValue) {
    if (!token || !daily || sent !== null) return;
    const index = daily.answers.length;
    setSent(value);
    setError('');
    sfx.pick();
    try {
      const reply = await answerDaily(token, daily.day, index, value);
      setDaily({ ...daily, answers: [...daily.answers, reply] });
      setShown(index);
      [sfx.lose, sfx.draw, sfx.win][reply.credit]!();
      // The friends of the result page come only after the last answer
      if (index === DAILY_TASKS - 1) load();
    } catch (err) {
      failed(err);
      if (daily.day !== today()) load();
    } finally {
      setSent(null);
    }
  }

  function goOn() {
    if (daily?.answers.length === DAILY_TASKS && rightOnes(daily.answers.map(a => a.credit)) >= 4) sfx.gameWin();
    setShown(null);
    // A screen reader and the keyboard go on from the next question
    requestAnimationFrame(() => top.current?.focus({ preventScroll: true }));
  }

  const credits = daily?.answers.map(a => a.credit) ?? [];
  const index = shown ?? credits.length;
  const task = daily?.tasks[index];
  const reply = shown === null ? undefined : daily?.answers[shown];
  const over = !!daily && !task;
  const waiting = (text: string) => (error
    ? <><p className="alert alert-danger" role="alert">{error}</p><button className="btn btn-primary" onClick={load}>Try again</button></>
    : <p className="muted" role="status">{text}</p>);

  return (
    <div className={`room-page daily ${over ? 'over' : ''}`}>
      <header className="room-topbar">
        <button className="icon-btn" onClick={() => navigate('/games')} aria-label="Leave" title="Leave"><Icon name="back" size={22} /></button>
        <div className="room-topbar-center">
          <span className="topbar-round">{DAILY_NAME}</span>
          {daily && <span className="topbar-sub">{dateText(daily.day)}</span>}
        </div>
        <RoomTools onOpenAudio={() => setAudioOpen(true)} />
      </header>

      {!daily ? (
        <main className="daily-main daily-wait">
          {waiting('Getting the bowl of today…')}
        </main>
      ) : (
        <main className="daily-main">
          <div className="daily-top">
            <DailyBowl date={String(Number(daily.day.slice(8)))} credits={credits} />
            {!over && <p className="daily-step"><b>{index + 1}</b> of {DAILY_TASKS}</p>}
          </div>

          {task ? (
            <section className={`daily-task ${reply ? 'answered' : ''} ${sent !== null ? 'sending' : ''}`} key={index}>
              <h1 ref={top} tabIndex={-1}>{task.text}</h1>
              {index === 0 && !reply && <p className="daily-rule">One try at each task. Everyone gets the same five today.</p>}
              {task.image && <img className="daily-flag" src={task.image} alt="The flag of the question" />}
              {error && !reply && <p className="alert alert-danger" role="alert">{error}</p>}
              {reply ? (
                <>
                  <DailyReveal task={task} answer={reply} />
                  <button ref={next} className="btn btn-primary btn-block btn-lg" onClick={goOn}>{index === DAILY_TASKS - 1 ? 'See the result' : 'Next'}</button>
                </>
              ) : (
                <div className="daily-answers">
                  {task.kind === 'pick' && <p className="tv-hint">There may be several. A wrong one takes a right one away.</p>}
                  <QuestionAnswer question={{ ...task, kind: kindOfQuestion(task.kind), clues: null, clock: NO_CLOCK }} myAnswer={sent} onAnswer={value => { void answer(value); }} paused />
                </div>
              )}
            </section>
          ) : daily.friends ? <DailyResult key={daily.day} daily={daily} onNextDay={load} /> : waiting('Counting…')}
        </main>
      )}
      <AudioSettingsSheet open={audioOpen} onClose={() => setAudioOpen(false)} />
    </div>
  );
}
