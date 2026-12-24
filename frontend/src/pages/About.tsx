import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { usePageTitle } from '../hooks/usePageTitle';
import { openXRay } from '../xray/open';
import './Lobby.css';
import './Profile.css';

// Update when the terms of use change
const TERMS_UPDATED = '21 December 2026';

export default function About() {
  const navigate = useNavigate();
  usePageTitle('About and terms');

  return (
    <div className="lobby-page">
      <header className="topbar">
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="Back"><Icon name="back" size={22} /></button>
      </header>

      <main className="lobby-main privacy">
        <h1>About and terms</h1>
        <p className="muted">BOWL is a free hobby project: games with friends, no ads and nothing to pay.</p>

        <section className="card">
          <h2>Terms</h2>
          <ul>
            <li><b>Be decent.</b> Your name, profile picture, bio and chat messages must not be offensive, harassing or illegal, and you must not pretend to be someone else.</li>
            <li><b>Play fair.</b> Don’t cheat, don’t use automated tools to play, and don’t try to overload or break into the service.</li>
            <li><b>Age limit:</b> children under 13 may use the service only with a guardian’s permission.</li>
            <li><b>The maintainer may</b> remove inappropriate content and close an account that breaks these terms.</li>
            <li><b>No guarantees.</b> The service is offered as it is. It may be unavailable at times, change or end, and stats may be lost.</li>
            <li><b>You can stop at any time</b> by deleting your account in your profile.</li>
          </ul>
          <p className="muted">
            The <Link to="/privacy">privacy page</Link> tells how personal data is handled. Terms updated {TERMS_UPDATED}.
          </p>
        </section>

        <section className="card">
          <h2>X-ray</h2>
          <p>See what the server really sends to your browser during a game, and check that the right answer comes only when the question is over. With a keyboard, press X on any page.</p>
          <button className="text-btn" onClick={openXRay}>Open the X-ray</button>
        </section>

        <section className="card">
          <h2>Credits and licences</h2>
          <ul>
            <li>
              <b>Flags:</b>{' '}
              <a href="https://github.com/lipis/flag-icons" target="_blank" rel="noreferrer">flag-icons</a>,
              © 2013 Panayiotis Lipiridis, MIT licence.
            </li>
            <li>
              <b>Music:</b> “Lofi again” (omfgdude) and “Kuia” (cinameng / James Gargette), CC0,{' '}
              <a href="https://opengameart.org" target="_blank" rel="noreferrer">OpenGameArt.org</a>.
            </li>
            <li>
              <b>Sound effects:</b> applause and cheering, CC0,{' '}
              <a href="https://bigsoundbank.com" target="_blank" rel="noreferrer">BigSoundBank.com</a>.
            </li>
            <li>
              <b>3D graphics:</b>{' '}
              <a href="https://threejs.org" target="_blank" rel="noreferrer">three.js</a>, © 2010–2026 three.js authors, MIT licence.
            </li>
            <li>
              <b>Voice of the trivia host:</b> made with AI from a written description, not a copy of a real person’s voice. Models: VoxCPM2 and Chatterbox Turbo.
            </li>
            <li>
              <b>Trivia questions:</b> written for BOWL with the help of AI and checked against the sources that are shown after a game, mostly Wikipedia.
            </li>
            <li><b>Fonts:</b> Inter and Space Grotesk, SIL Open Font License.</li>
          </ul>
          <p className="muted">Thanks to everyone who made them!</p>
        </section>
      </main>
    </div>
  );
}
