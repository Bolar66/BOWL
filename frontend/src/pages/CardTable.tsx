import { Link } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import BackLink from '../components/BackLink';
import BowlArt from '../components/BowlArt';
import { usePageTitle } from '../hooks/usePageTitle';
import './Lobby.css';

// The card games, behind one poster of the front page
export default function CardTable() {
  usePageTitle('Card Table');
  return (
    <div className="lobby-page">
      <AppHeader left={<BackLink to="/games">Games</BackLink>} />
      <main className="lobby-main card-table">
        <h1 className="page-title">Card Table</h1>
        <div className="posters">
          <Link to="/last-card" className="poster poster-last-card">
            <span className="poster-text">
              <b className="poster-title">Last Card</b>
              <span className="poster-sub">Follow the colour and empty your hand first, <span className="together">2–6 players</span></span>
            </span>
            <BowlArt pieces="last-card" />
          </Link>
          <Link to="/fifty-two" className="poster poster-fifty-two">
            <span className="poster-text">
              <b className="poster-title">52</b>
              <span className="poster-sub">Poker and tricks with the same five cards, <span className="together">2–6 players</span></span>
            </span>
            <BowlArt pieces="fifty-two" />
          </Link>
          <Link to="/holdem" className="poster poster-holdem">
            <span className="poster-text">
              <b className="poster-title">Texas Hold’em</b>
              <span className="poster-sub">Poker in the arena, with play chips only, <span className="together">2–6 players</span></span>
            </span>
            <BowlArt pieces="holdem" />
          </Link>
        </div>
      </main>
    </div>
  );
}
