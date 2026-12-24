import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PRACTICE_ROUNDS, sealOf, type Hand, type Outcome, type PracticeEnd, type PracticeReply } from '../../../shared/mind';
import { meetTheBowl, type Opponent } from '../api/practice';
import { AuthError, Refused } from '../api/request';
import AudioSettingsSheet from '../components/AudioSettings';
import BowlFace, { type Mood } from '../components/BowlFace';
import HabitList from '../components/HabitList';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import PickButtons from '../components/PickButtons';
import RoomTools from '../components/RoomTools';
import { prepareSounds, setMusic } from '../constants/music';
import { firstLine, lastLine, lineAfter, moodAfter, waitingLine, type Line } from '../constants/practice';
import { sfx } from '../constants/sound';
import { SYMBOL_INFO } from '../constants/symbols';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/usePageTitle';
import './Room.css';
import './Practice.css';

const TITLE = 'Beat the Bowl';
// The first rounds are looked at a little longer, until the player knows how it goes
const LOOK_MS = [1500, 1000] as const;
const SLOW_ROUNDS = 5;
// The bowl says something before every third round
const TALKS_EVERY = 3;

interface Duel { mine: Hand; reply: PracticeReply | null; honest: boolean | null }
interface Game { opponent: Opponent; results: Outcome[]; seal: string | null; duel: Duel | null; end: PracticeEnd | null }

// The practice mode of rock-paper-scissors: 30 quick rounds against a bowl that learns how the player plays
export default function Practice() {
  const { token, logout } = useAuth();
  const navigate = useNavigate();
  const [game, setGame] = useState<Game | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mood, setMood] = useState<Mood>('sly');
  const [line, setLine] = useState<Line>({ text: 'Think of a hand. I might already know it.' });
  const [rulesOpen, setRulesOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const next = useRef<ReturnType<typeof setTimeout>>(undefined);
  usePageTitle(TITLE);

  const playing = !!game && !game.end;
  useEffect(() => { prepareSounds({ music: true }); }, []);
  useEffect(() => { setMusic(playing ? 'game' : 'menu'); }, [playing]);
  useEffect(() => () => clearTimeout(next.current), []);

  const failed = useCallback((err: unknown) => {
    if (err instanceof AuthError) { logout(); return; }
    setError(err instanceof Error ? err.message : 'Something went wrong');
  }, [logout]);

  async function start() {
    if (!token || busy) return;
    setBusy(true);
    setError('');
    try {
      const opponent = await meetTheBowl(token);
      setGame({ opponent, results: [], seal: opponent.seal, duel: null, end: null });
      setMood('calm');
      setLine(firstLine());
    } catch (err) {
      failed(err);
    } finally {
      setBusy(false);
    }
  }

  async function pick(mine: Hand) {
    if (!game || game.end || game.duel) return;
    const { opponent, seal, results } = game;
    setError('');
    sfx.pick();
    setGame({ ...game, duel: { mine, reply: null, honest: null } });
    let reply: PracticeReply;
    try {
      reply = await opponent.play(results.length + 1, mine);
    } catch (err) {
      // The server has forgotten the game, e.g. after a long break. The first page has the button for a new one.
      setGame(err instanceof Refused && err.status === 409 ? null : game);
      failed(err);
      return;
    }
    // The browser opens the seal itself
    const opened = seal && await sealOf(reply.hand, reply.salt);
    const honest = seal && opened ? opened === seal : null;
    const now = [...results, reply.outcome];
    setGame({ ...game, results: now, duel: { mine: reply.mine, reply, honest } });
    setMood(moodAfter[reply.outcome]);
    setLine(lineAfter(reply));
    sfx.flip();
    if (reply.outcome === 'win') sfx.win(); else if (reply.outcome === 'loss') sfx.lose(); else sfx.draw();
    next.current = setTimeout(() => {
      setGame({ opponent, results: now, seal: reply.seal, duel: null, end: reply.end });
      if (reply.end) {
        const { won, lost, habits } = reply.end;
        const last = lastLine(won, lost, habits.length > 0);
        setMood(last.mood);
        setLine(last);
        if (won > lost) sfx.gameWin();
        return;
      }
      setMood(now.length > 8 ? 'sly' : 'calm');
      if (now.length % TALKS_EVERY === 0) setLine(waitingLine(now.length > 8));
    }, now.length <= SLOW_ROUNDS ? LOOK_MS[0] : LOOK_MS[1]);
  }

  const count = (what: Outcome) => game?.results.filter(r => r === what).length ?? 0;
  const duel = game?.duel;
  const reply = duel?.reply;
  const end = game?.end;

  return (
    <div className="room-page practice">
      <header className="room-topbar">
        <button className="icon-btn" onClick={() => navigate('/rps')} aria-label="Leave" title="Leave"><Icon name="back" size={22} /></button>
        <div className="room-topbar-center"><span className="topbar-round">{playing ? `Round ${Math.min(game.results.length + (reply ? 0 : 1), PRACTICE_ROUNDS)} of ${PRACTICE_ROUNDS}` : TITLE}</span></div>
        <RoomTools unread={0} onOpenAudio={() => setAudioOpen(true)} />
      </header>

      {game && (
        <section className="practice-score" aria-label="Score">
          <div><b>{count('win')}</b><span>You</span></div>
          <div className="practice-rounds" aria-hidden="true">{Array.from({ length: PRACTICE_ROUNDS }, (_, i) => <i key={i} className={game.results[i] ?? ''} />)}</div>
          <div><b>{count('loss')}</b><span>Bowl</span></div>
        </section>
      )}

      <main className={`practice-main ${end ? 'over' : ''}`}>
        {playing && <h1 className="sr-only">{TITLE}</h1>}
        <div className="practice-scene">
          <p key={line.text} className="practice-says" aria-live="polite">{line.text}{line.small && <small>{line.small}</small>}</p>
          <div className="practice-bowl">
            <BowlFace mood={mood} />
            {duel && <Card who="mine" hand={duel.mine} result={reply?.outcome} />}
            {reply && <Card who="theirs" hand={reply.hand} result={reply.outcome} />}
          </div>
          {playing && (
            <p className={`practice-seal ${duel?.honest ? 'ok' : ''}`}>
              {duel?.honest === false ? 'The seal does not match!' : duel?.honest ? <b>Seal opened, the hand is the same</b> : game.seal ? <>Its hand is locked: <b>{game.seal.slice(0, 12)}…</b></> : ' '}
            </p>
          )}
        </div>

        {error && <p className="alert alert-danger" role="alert">{error}</p>}

        {!game ? (
          <section className="practice-intro">
            <h1 className="page-title">{TITLE}</h1>
            <p className="muted">Rock, paper, scissors, {PRACTICE_ROUNDS} quick rounds. The bowl learns how you play. Try to be impossible to read.</p>
            <button className="btn btn-primary btn-block btn-lg" onClick={start} disabled={busy}>{busy ? 'Waking the bowl…' : 'Play'}</button>
            <button className="text-btn" onClick={() => setRulesOpen(true)}>How does it know?</button>
          </section>
        ) : end ? (
          <section className="practice-end">
            <h1>{end.won > end.lost ? 'You win' : end.won === end.lost ? 'A draw' : 'The bowl wins'} {Math.max(end.won, end.lost)}–{Math.min(end.won, end.lost)}</h1>
            {end.habits.length ? <HabitList habits={end.habits} /> : <p className="muted">The bowl found no clear habit in your hands. You are hard to read!</p>}
            {bestText(game.opponent, end)}
            <button className="btn btn-primary btn-block btn-lg" onClick={start} disabled={busy}>Play again</button>
            <button className="text-btn" onClick={() => setRulesOpen(true)}>How does it know?</button>
          </section>
        ) : (
          <div className="pick-dock"><PickButtons mode="classic" onPick={hand => { void pick(hand as Hand); }} disabled={!!duel} pickedSymbol={duel?.mine ?? null} /></div>
        )}
      </main>

      <Modal open={rulesOpen} label="How does it know?" onBackdrop={() => setRulesOpen(false)}>
        <h2 className="sheet-title">How does it know?</h2>
        <p className="muted">The bowl has eleven little readers. One looks only at your last hand, another at how the last three rounds went, and so on. Each guesses what you play next, and the bowl believes the one that has been right most often lately.</p>
        <h3>Can it peek?</h3>
        <p className="muted">No. Its hand is locked before you choose, and the number under it is the seal of that hand. After the round your own browser opens the seal and checks that the hand has not changed.</p>
        <button className="btn btn-primary btn-block" onClick={() => setRulesOpen(false)}>Got it</button>
      </Modal>
      <AudioSettingsSheet open={audioOpen} onClose={() => setAudioOpen(false)} />
    </div>
  );
}

function Card({ who, hand, result }: { who: 'mine' | 'theirs'; hand: Hand; result?: Outcome }) {
  const won = result === (who === 'mine' ? 'win' : 'loss');
  const lost = result === (who === 'mine' ? 'loss' : 'win');
  return (
    <div className={`practice-card ${who} ${won ? 'won' : lost ? 'lost' : ''}`}>
      <span className="sr-only">{who === 'mine' ? 'You:' : 'The bowl:'}</span>
      <i aria-hidden="true">{SYMBOL_INFO[hand]!.emoji}</i>{SYMBOL_INFO[hand]!.label}
    </div>
  );
}

function bestText({ best, offline }: Opponent, { won, lost }: PracticeEnd) {
  if (offline) return <p className="faint">You played without a connection, so this game is not saved.</p>;
  if (!best) return null;
  return <p className="faint">{won - lost > best.won - best.lost ? 'Your best game so far!' : `Your best game: ${best.won}–${best.lost}`}</p>;
}
