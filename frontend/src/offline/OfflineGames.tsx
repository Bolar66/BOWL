import { useEffect, useState } from 'react';
import BowlArt from '../components/BowlArt';
import { readyGames, type OfflineGame } from './ready';
import './OfflineGames.css';

const GAMES: Record<OfflineGame, { path: string; title: string; text: string; pieces: 'kpsl' | 'shuffleboard' }> = {
  practice: { path: '/rps/practice', title: 'Beat the Bowl', text: 'Rock, paper, scissors, 30 quick rounds', pieces: 'kpsl' },
  shuffleboard: { path: '/shuffleboard/offline', title: 'Shuffleboard', text: 'Against Otto, the bot', pieces: 'shuffleboard' },
};

// The games that this device can play without a connection. onFound tells how many there are.
export default function OfflineGames({ onPlay, onFound }: { onPlay: (path: string) => void; onFound: (count: number) => void }) {
  const [games, setGames] = useState<OfflineGame[]>([]);
  useEffect(() => {
    let gone = false;
    void readyGames().then(found => { if (!gone) { setGames(found); onFound(found.length); } });
    return () => { gone = true; };
  }, [onFound]);

  if (games.length === 0) return null;
  return (
    <div className="offline-games">
      {games.map(game => {
        const { path, title, text, pieces } = GAMES[game];
        return (
          <button key={game} type="button" className="offline-game" onClick={() => onPlay(path)}>
            <BowlArt pieces={pieces} />
            <b>{title}</b>
            <span>{text}</span>
          </button>
        );
      })}
    </div>
  );
}
