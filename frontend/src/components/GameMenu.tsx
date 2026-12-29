import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import AppHeader from './AppHeader';
import BackLink from './BackLink';
import BowlArt from './BowlArt';
import Icon from './Icon';
import JoinRoomForm from './JoinRoomForm';
import { createLiveRoom, type MenuGame } from '../api/liveRooms';
import { AuthError, isLostOnTheWay } from '../api/request';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/usePageTitle';
import '../pages/Lobby.css';
import '../pages/Flags.css';

// The front page of a game: a room for friends, a solo game and joining with a code. Every game gives only its own texts.
export default function GameMenu({ kind, path, title, lead, roomText, soloText, records, offline, back = { to: '/games', text: 'Games' } }: {
  kind: MenuGame;
  path: string;
  title: string;
  lead: string;
  roomText: ReactNode;
  soloText: string;
  records?: ReactNode;
  // The address of a solo game that needs no connection
  offline?: string;
  back?: { to: string; text: string };
}) {
  const { token, logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<'solo' | 'room' | null>(null);
  const [error, setError] = useState('');
  usePageTitle(title);

  async function start(solo: boolean) {
    if (!token || busy) return;
    setBusy(solo ? 'solo' : 'room');
    setError('');
    try {
      navigate(`${path}/${await createLiveRoom(kind, token, { solo })}`);
    } catch (err) {
      if (err instanceof AuthError) { logout(); return; }
      if (solo && offline && isLostOnTheWay(err)) { navigate(offline); return; }
      setError(err instanceof Error ? err.message : 'Something went wrong');
      setBusy(null);
    }
  }

  return (
    <div className="lobby-page">
      <AppHeader left={<BackLink to={back.to}>{back.text}</BackLink>} />

      <main className="lobby-main game-home">
        <section className="game-intro">
          <h1 className="page-title">{title}</h1>
          <BowlArt pieces={kind} />
          <p className="muted game-lead">{lead}</p>
        </section>

        <div className="game-actions">
          {error && <p className="alert alert-danger" role="alert">{error}</p>}

          <div className="flag-mode-grid">
            <button className="flag-mode primary" onClick={() => start(false)} disabled={busy !== null}>
              <Icon name="friends" size={28} />
              <b>{busy === 'room' ? 'Creating…' : 'Play with friends'}</b>
              <span>{roomText}</span>
            </button>
            <button className="flag-mode" onClick={() => start(true)} disabled={busy !== null}>
              <Icon name="target" size={28} />
              <b>{busy === 'solo' ? 'Opening…' : 'Play solo'}</b>
              <span>{soloText}</span>
            </button>
          </div>

          <JoinRoomForm onJoin={code => navigate(`${path}/${code}`)} disabled={busy !== null} />

          {records}
        </div>
      </main>
    </div>
  );
}
