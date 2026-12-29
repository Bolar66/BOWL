import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from './Modal';
import BowlArt from './BowlArt';
import { useAuth } from '../context/AuthContext';
import { createGame } from '../api/games';
import { createLiveRoom, type MenuGame } from '../api/liveRooms';
import { AuthError } from '../api/request';
import { SHOW_NAME } from '../constants/trivia';
import { withInvite } from '../hooks/useInviteOnArrival';
import { MAX_PLAYERS as KPSL_MAX } from '../../../shared/kpsl';
import { MAX_PLAYERS as FLAGS_MAX } from '../../../shared/flags';
import { TRIVIA_MAX_PLAYERS } from '../../../shared/trivia';
import { SHUFFLEBOARD_PLAYERS } from '../../../shared/shuffleboard';
import { LAST_CARD_PLAYERS } from '../../../shared/lastCard';
import { FIFTY_TWO_PLAYERS } from '../../../shared/fiftyTwo';
import { HOLDEM_PLAYERS } from '../../../shared/holdem';
import '../pages/Lobby.css';
import './InviteToGameSheet.css';

type Game = 'kpsl' | MenuGame;
// open makes a new room and gives its address
const GAMES: { game: Game; name: string; players: string; open: (token: string) => Promise<string> }[] = [
  { game: 'kpsl', name: 'Rock Paper Scissors', players: `2–${KPSL_MAX} players`, open: async token => `/room/${(await createGame(token, 'classic', 3)).room_code}` },
  { game: 'flags', name: 'Flag Quiz', players: `2–${FLAGS_MAX} players`, open: async token => `/flag-quiz/${await createLiveRoom('flags', token, { solo: false })}` },
  { game: 'trivia', name: SHOW_NAME, players: `2–${TRIVIA_MAX_PLAYERS} players`, open: async token => `/trivia/${await createLiveRoom('trivia', token, { solo: false })}` },
  { game: 'shuffleboard', name: 'Shuffleboard', players: `${SHUFFLEBOARD_PLAYERS} players`, open: async token => `/shuffleboard/${await createLiveRoom('shuffleboard', token, { solo: false })}` },
  { game: 'last-card', name: 'Last Card', players: `2–${LAST_CARD_PLAYERS.max} players`, open: async token => `/last-card/${await createLiveRoom('last-card', token, { solo: false })}` },
  { game: 'fifty-two', name: '52', players: `2–${FIFTY_TWO_PLAYERS.max} players`, open: async token => `/fifty-two/${await createLiveRoom('fifty-two', token, { solo: false })}` },
  { game: 'holdem', name: 'Texas Hold’em', players: `2–${HOLDEM_PLAYERS.max} players`, open: async token => `/holdem/${await createLiveRoom('holdem', token, { solo: false })}` },
];

// "Invite to a game" in the friend list and in a friend's profile: the game is picked here, and the friend is invited when
// you are in the new room (useInviteOnArrival)
export default function InviteToGameSheet({ friend, onClose }: { friend: { id: number; username: string } | null; onClose: () => void }) {
  const { token, logout } = useAuth();
  const navigate = useNavigate();
  const [opening, setOpening] = useState<Game | null>(null);
  const [error, setError] = useState('');

  function close() {
    if (opening) return;
    setError('');
    onClose();
  }

  async function pick({ game, open }: (typeof GAMES)[number]) {
    if (!token || !friend || opening) return;
    setOpening(game);
    setError('');
    try {
      navigate(await open(token), withInvite(friend.id));
    } catch (err) {
      if (err instanceof AuthError) { logout(); return; }
      setError(err instanceof Error ? err.message : 'Creating the room failed');
      setOpening(null);
    }
  }

  return (
    <Modal open={!!friend} label="Pick a game" onBackdrop={close}>
      <h2 className="sheet-title">Pick a game</h2>
      <p className="sheet-sub invite-to"><b>{friend?.username}</b> gets an invite to your new room.</p>
      {error && <p className="alert alert-warn" role="alert">{error}</p>}
      <div className="posters mini-posters">
        {GAMES.map(g => (
          <button key={g.game} className={`poster poster-${g.game}`} onClick={() => pick(g)} disabled={!!opening} aria-busy={opening === g.game}>
            <span className="poster-text">
              <b className="poster-title">{g.name}</b>
              <span className="poster-sub">{opening === g.game ? 'Opening a room…' : g.players}</span>
            </span>
            <BowlArt pieces={g.game} />
          </button>
        ))}
      </div>
      <button className="btn btn-ghost btn-block" onClick={close} disabled={!!opening}>Cancel</button>
    </Modal>
  );
}
