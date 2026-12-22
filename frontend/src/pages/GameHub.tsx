import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AppHeader from '../components/AppHeader';
import BowlArt from '../components/BowlArt';
import BowlLogo from '../components/BowlLogo';
import FeedbackSheet from '../components/FeedbackSheet';
import Icon, { type IconName } from '../components/Icon';
import InstallHint from '../components/InstallHint';
import WhatsNew from '../components/WhatsNew';
import { hasUnseenWhatsNew } from '../constants/whatsNew';
import { SHOW_NAME } from '../constants/trivia';
import { usePageTitle } from '../hooks/usePageTitle';
import MovedGuide from '../components/MovedGuide';
import { shouldShowMovedGuide } from '../constants/movedGuide';
import './Lobby.css';

// Coming games are shown locked in the menu, so that players see what is on the way
const COMING_SOON: { icon: IconName; title: string }[] = [
  { icon: 'dice', title: 'Dice games' },
];

// The game menu: the first view after logging in, where the game is chosen
export default function GameHub() {
  const { user } = useAuth();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(hasUnseenWhatsNew);
  usePageTitle('Games');
  // Those who came from the old address get the guide first
  const [movedOpen, setMovedOpen] = useState(shouldShowMovedGuide);

  return (
    <div className="lobby-page">
      <AppHeader left={<BowlLogo size={36} />} />
      <FeedbackSheet open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
      <MovedGuide open={movedOpen} onClose={() => setMovedOpen(false)} />
      <WhatsNew open={whatsNewOpen && !movedOpen} onClose={() => setWhatsNewOpen(false)} />

      <main className="lobby-main hub">
        <h1 className="page-title">What shall we play{user && <span className="hub-name">, {user.username}</span>}?</h1>

        <InstallHint />

        <div className="posters">
          <Link to="/rps" className="poster poster-kpsl">
            <span className="poster-text">
              <b className="poster-title">Rock Paper Scissors</b>
              <span className="poster-sub">Classic or Lizard–Spock, <span className="together">2–4 players</span></span>
            </span>
            <BowlArt pieces="kpsl" />
          </Link>

          <Link to="/flag-quiz" className="poster poster-flags">
            <span className="poster-text">
              <b className="poster-title">Flag Quiz</b>
              <span className="poster-sub">Four levels, alone or with friends</span>
            </span>
            <BowlArt pieces="flags" />
          </Link>

          <Link to="/trivia" className="poster poster-trivia">
            <span className="poster-text">
              <b className="poster-title">{SHOW_NAME}</b>
              <span className="poster-sub">Trivia in a TV studio, <span className="together">1–6 players</span></span>
            </span>
            <BowlArt pieces="trivia" />
          </Link>
        </div>

        <div className="hub-foot">
          <p className="coming-soon">
            <span>Coming soon</span>
            {COMING_SOON.map(g => <span key={g.title} className="coming-chip"><Icon name={g.icon} size={18} />{g.title}</span>)}
          </p>
          <div className="hub-links">
            <button className="feedback-link" onClick={() => setWhatsNewOpen(true)}><span>What’s new?</span></button>
            <button className="feedback-link" onClick={() => setFeedbackOpen(true)}><span>Give feedback</span></button>
          </div>
        </div>
      </main>
    </div>
  );
}
