import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { createGame, joinGame } from '../api/games';
import { createLiveRoom } from '../api/liveRooms';
import { AuthError } from '../api/request';
import AppHeader from '../components/AppHeader';
import BackLink from '../components/BackLink';
import BowlArt from '../components/BowlArt';
import BowlFace from '../components/BowlFace';
import JoinRoomForm from '../components/JoinRoomForm';
import Modal from '../components/Modal';
import RulesList from '../components/RulesList';
import { COMPACT, useMedia } from '../hooks/useMedia';
import { usePageTitle } from '../hooks/usePageTitle';
import './Lobby.css';
import './Practice.css';

// Two channels that lead to the bowl, as in the bracket of a cup
const cupIcon = (
  <svg className="cup-icon" viewBox="0 0 48 48" aria-hidden="true">
    <path className="cup-channels" d="M7 10v6q0 5 5 5h2q5 0 5 5v4M41 10v6q0 5-5 5h-2q-5 0-5 5v4" />
    <circle cx="7" cy="8" r="5.5" /><circle cx="41" cy="8" r="5.5" />
    <path className="cup-bowl" d="M8 29h32a1.500 1.500 0 0 1 1.500 1.700C40 40 33 45 24 45S8 40 6.500 30.700A1.500 1.500 0 0 1 8 29Z" />
  </svg>
);

// The front page of rock-paper-scissors: a room of one's own, or joining a friend's room
export default function Lobby() {
  const { token, logout } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'create' | 'bot' | 'cup' | 'join' | null>(null);
  const [howTo, setHowTo] = useState(false);
  const compact = useMedia(COMPACT);
  const navigate = useNavigate();
  usePageTitle('Rock Paper Scissors');

  function handleError(err: unknown) {
    if (err instanceof AuthError) { logout(); return; }
    setError(err instanceof Error ? err.message : 'Unknown error');
  }

  // With a bot the room is ready to start at once; the bot is added in the room (see Room.tsx)
  async function handleCreate(withBot: boolean) {
    if (busy) return;
    setError('');
    setBusy(withBot ? 'bot' : 'create');
    try {
      const game = await createGame(token!, 'classic', 3);
      navigate(`/room/${game.room_code}`, { state: withBot ? { addBot: true } : null });
    } catch (err) {
      handleError(err);
      setBusy(null);
    }
  }

  async function handleCup() {
    if (busy) return;
    setError('');
    setBusy('cup');
    try {
      navigate(`/knockout/${await createLiveRoom('knockout', token!, {})}`);
    } catch (err) {
      handleError(err);
      setBusy(null);
    }
  }

  async function handleJoin(code: string) {
    if (busy) return;
    setError('');
    setBusy('join');
    try {
      const result = await joinGame(token!, code);
      navigate(`${result.knockout ? '/knockout' : '/room'}/${result.roomCode}`);
    } catch (err) {
      handleError(err);
      setBusy(null);
    }
  }

  const steps = (
    <ol className="how-to">
      <li><span>1</span>Everyone picks a hand before time runs out</li>
      <li><span>2</span>All hands are shown at once, and a draw is played again</li>
      <li><span>3</span>Being too late costs a heart. First to the target wins</li>
    </ol>
  );

  return (
    <div className="lobby-page">
      <AppHeader left={<BackLink to="/games">Games</BackLink>} />

      <main className="lobby-main game-home">
        <section className="game-intro">
          <h1 className="page-title">Rock Paper Scissors</h1>
          <BowlArt pieces="kpsl" />
          {compact ? <p className="muted game-lead">2–4 players, Classic or Lizard–Spock.</p> : steps}
        </section>

        <div className="game-actions">
          {error && <p className="alert alert-danger" role="alert">{error}</p>}

          <section className="card lobby-card">
            <div className="section-head">
              <h2>New game</h2>
              {compact && <button className="text-btn" onClick={() => setHowTo(true)}>How to play</button>}
            </div>
            <p className="muted">Friends join your room with a code. If you’re alone, play against a bot.</p>
            <button className="btn btn-primary btn-block btn-lg" onClick={() => handleCreate(false)} disabled={busy !== null}>
              {busy === 'create' ? 'Creating…' : 'Create a room'}
            </button>
            <button className="btn btn-secondary btn-block" onClick={() => handleCreate(true)} disabled={busy !== null}>
              {busy === 'bot' ? 'Creating…' : 'Play against a bot'}
            </button>
          </section>

          <div className="game-extras">
            <button className="setup-open" onClick={handleCup} disabled={busy !== null}>
              {cupIcon}
              <span className="disclosure-text"><b>Knockout</b><span>{busy === 'cup' ? 'Creating…' : 'A cup for 3–8'}</span></span>
            </button>
            <button className="setup-open" onClick={() => navigate('/rps/practice')}>
              <BowlFace mood="sly" />
              <span className="disclosure-text"><b>Beat the Bowl</b><span>It learns you</span></span>
            </button>
          </div>

          <JoinRoomForm onJoin={handleJoin} disabled={busy !== null} joining={busy === 'join'} />
        </div>
      </main>

      <Modal open={howTo && compact} label="How to play" onBackdrop={() => setHowTo(false)}>
        <h2 className="sheet-title">How to play</h2>
        {steps}
        <RulesList mode="classic" />
        <button className="btn btn-secondary btn-block" onClick={() => setHowTo(false)}>Close</button>
      </Modal>
    </div>
  );
}
