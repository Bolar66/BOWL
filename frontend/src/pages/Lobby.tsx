import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { createGame, joinGame } from '../api/games';
import { AuthError } from '../api/request';
import AppHeader from '../components/AppHeader';
import BackLink from '../components/BackLink';
import BowlArt from '../components/BowlArt';
import BowlFace from '../components/BowlFace';
import Icon from '../components/Icon';
import JoinRoomForm from '../components/JoinRoomForm';
import Modal from '../components/Modal';
import RulesList from '../components/RulesList';
import { COMPACT, useMedia } from '../hooks/useMedia';
import { usePageTitle } from '../hooks/usePageTitle';
import './Lobby.css';
import './Practice.css';

// The front page of rock-paper-scissors: a room of one's own, or joining a friend's room
export default function Lobby() {
  const { token, logout } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'create' | 'bot' | 'join' | null>(null);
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

  async function handleJoin(code: string) {
    if (busy) return;
    setError('');
    setBusy('join');
    try {
      const result = await joinGame(token!, code);
      navigate(`/room/${result.roomCode}`);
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

          <button className="setup-open practice-open" onClick={() => navigate('/rps/practice')}>
            <BowlFace mood="sly" />
            <span className="disclosure-text"><b>Beat the Bowl</b><span>It learns how you play</span></span>
            <Icon name="next" />
          </button>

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
