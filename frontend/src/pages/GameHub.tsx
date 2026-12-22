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
import { usePageTitle } from '../hooks/usePageTitle';
import MovedGuide from '../components/MovedGuide';
import { shouldShowMovedGuide } from '../constants/movedGuide';
import './Lobby.css';

// Coming games are shown locked in the menu, so that players see what is on the way
const COMING_SOON: { icon: IconName; title: string }[] = [
  { icon: 'quiz', title: 'Tietovisa' },
  { icon: 'dice', title: 'Noppapelit' },
];

// The game menu: the first view after logging in, where the game is chosen
export default function GameHub() {
  const { user } = useAuth();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(hasUnseenWhatsNew);
  usePageTitle('Pelit');
  // Those who came from the old address get the guide first
  const [movedOpen, setMovedOpen] = useState(shouldShowMovedGuide);

  return (
    <div className="lobby-page">
      <AppHeader left={<BowlLogo size={36} />} />
      <FeedbackSheet open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
      <MovedGuide open={movedOpen} onClose={() => setMovedOpen(false)} />
      <WhatsNew open={whatsNewOpen && !movedOpen} onClose={() => setWhatsNewOpen(false)} />

      <main className="lobby-main hub">
        <h1 className="page-title">Mitä pelataan{user && <span className="hub-name">, {user.username}</span>}?</h1>

        <InstallHint />

        <div className="posters">
          <Link to="/kpsl" className="poster poster-kpsl">
            <span className="poster-text">
              <b className="poster-title">Kivi, paperi, sakset</b>
              <span className="poster-sub">Klassinen tai Lisko–Spock, 2–4 pelaajaa</span>
            </span>
            <BowlArt pieces="kpsl" />
          </Link>

          <Link to="/lippu" className="poster poster-flags">
            <span className="poster-text">
              <b className="poster-title">Lippuvisa</b>
              <span className="poster-sub">Neljä tasoa, yksin tai kavereiden kanssa</span>
            </span>
            <BowlArt pieces="flags" />
          </Link>
        </div>

        <div className="hub-foot">
          <p className="coming-soon">
            <span>Tulossa</span>
            {COMING_SOON.map(g => <span key={g.title} className="coming-chip"><Icon name={g.icon} size={18} />{g.title}</span>)}
          </p>
          <div className="hub-links">
            <button className="feedback-link" onClick={() => setWhatsNewOpen(true)}><span>Mitä uutta?</span></button>
            <button className="feedback-link" onClick={() => setFeedbackOpen(true)}><span>Anna palautetta</span></button>
          </div>
        </div>
      </main>
    </div>
  );
}
