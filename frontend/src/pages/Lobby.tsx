import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { AuthError, createGame, joinGame } from '../api/games';
import AppHeader from '../components/AppHeader';
import BackLink from '../components/BackLink';
import BowlArt from '../components/BowlArt';
import JoinRoomForm from '../components/JoinRoomForm';
import Modal from '../components/Modal';
import RulesList from '../components/RulesList';
import { COMPACT, useMedia } from '../hooks/useMedia';
import { usePageTitle } from '../hooks/usePageTitle';
import './Lobby.css';

// The front page of rock-paper-scissors: a room of one's own, or joining a friend's room
export default function Lobby() {
  const { token, logout } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'create' | 'bot' | 'join' | null>(null);
  const [howTo, setHowTo] = useState(false);
  const compact = useMedia(COMPACT);
  const navigate = useNavigate();
  usePageTitle('Kivi, paperi, sakset');

  function handleError(err: unknown) {
    if (err instanceof AuthError) { logout(); return; }
    setError(err instanceof Error ? err.message : 'Tuntematon virhe');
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
      <li><span>1</span>Kaikki valitsevat käden ennen kuin aika loppuu</li>
      <li><span>2</span>Kädet paljastetaan yhtä aikaa, ja tasapelissä uusitaan</li>
      <li><span>3</span>Myöhästyminen vie sydämen. Ensin tavoitteeseen voittaa</li>
    </ol>
  );

  return (
    <div className="lobby-page">
      <AppHeader left={<BackLink to="/pelit">Pelit</BackLink>} />

      <main className="lobby-main game-home">
        <section className="game-intro">
          <h1 className="page-title">Kivi, paperi, sakset</h1>
          <BowlArt pieces="kpsl" />
          {compact ? <p className="muted game-lead">2–4 pelaajaa, klassinen tai Lisko–Spock.</p> : steps}
        </section>

        <div className="game-actions">
          {error && <p className="alert alert-danger" role="alert">{error}</p>}

          <section className="card lobby-card">
            <div className="section-head">
              <h2>Uusi peli</h2>
              {compact && <button className="text-btn" onClick={() => setHowTo(true)}>Näin pelataan</button>}
            </div>
            <p className="muted">Kaverit pääsevät huoneeseen koodilla. Yksin pelatessa vastaan tulee botti.</p>
            <button className="btn btn-primary btn-block btn-lg" onClick={() => handleCreate(false)} disabled={busy !== null}>
              {busy === 'create' ? 'Luodaan…' : 'Luo huone'}
            </button>
            <button className="btn btn-secondary btn-block" onClick={() => handleCreate(true)} disabled={busy !== null}>
              {busy === 'bot' ? 'Luodaan…' : 'Pelaa bottia vastaan'}
            </button>
          </section>

          <JoinRoomForm onJoin={handleJoin} disabled={busy !== null} joining={busy === 'join'} />
        </div>
      </main>

      <Modal open={howTo && compact} label="Näin pelataan" onBackdrop={() => setHowTo(false)}>
        <h2 className="sheet-title">Näin pelataan</h2>
        {steps}
        <RulesList mode="classic" />
        <button className="btn btn-secondary btn-block" onClick={() => setHowTo(false)}>Sulje</button>
      </Modal>
    </div>
  );
}
