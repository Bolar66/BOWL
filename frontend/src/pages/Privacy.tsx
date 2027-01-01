import { useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { usePageTitle } from '../hooks/usePageTitle';
import './Lobby.css';
import './Profile.css';

// The maintainer's contact details for the privacy page (GDPR requires the contact details of the controller)
const CONTACT = 'Ville Kantonen, bowl.pelit@gmail.com';

export default function Privacy() {
  const navigate = useNavigate();
  usePageTitle('Privacy');

  return (
    <div className="lobby-page">
      <header className="topbar">
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="Back"><Icon name="back" size={22} /></button>
      </header>

      <main className="lobby-main privacy">
        <h1>Privacy</h1>
        <p className="muted">In short: we store only what the game needs to work. No ads, no tracking.</p>

        <section className="card">
          <h2>What is stored</h2>
          <ul>
            <li><b>Your username</b> and, if you have created an account, <b>your password</b> as a hash (bcrypt). Nobody can read the password itself.</li>
            <li><b>Your email address</b>, if you add one: it is used only for resetting your password, and others can’t see it. A new address is taken into use only when you open the confirmation link sent to it; an unconfirmed address is deleted after 24 hours.</li>
            <li><b>A profile picture</b>, if you add one (an emoji, a colour or your own picture), and the look of <b>your puppet</b>.</li>
            <li><b>Game data:</b> the games you have played, your picks in each round, and the stats and habits counted from them. The trivia game also remembers which questions you have already had, so that you get new ones, and the Daily Bowl keeps your answers. Your friends see how many of the day’s tasks you got right.</li>
            <li><b>Friends:</b> your friend code, friendships and friend requests. A declined request is remembered for 30 days, so that it can’t be sent again right away. Your friends see your public profile (bio, cover picture, stats) and whether you are online or in a game.</li>
            <li><b>Notifications</b>, if you turn them on: the browser’s push subscription, which delivers game invites and friend requests to your phone. A friend who invites you is told whether the invite reached you. You can turn them off at any time.</li>
            <li><b>Feedback</b>, if you send any: the message, your username, and the type of your browser and device for finding faults. It is deleted with your account. The maintainer also gets it by email, and deletes that copy if you ask.</li>
            <li><b>Security log:</b> failed logins, and changes of the password, the email and the account, to protect accounts from misuse. Of the IP address only a keyed hash is stored, and the address can’t be read from it. Entries are deleted after 90 days.</li>
            <li><b>Usage totals:</b> every day the server counts how many games are started and finished and how many accounts are created. The numbers are only totals and don’t show who played.</li>
            <li><b>Faults:</b> if something breaks in your browser, the server gets the error message, its place in the code, the page and the kind of device, such as “iOS Safari”. Nothing tells who you are, and names, codes and numbers are removed. Faults are deleted 30 days after they were last seen.</li>
          </ul>
          <p className="muted">Other players in the same room see your name and profile picture.</p>
        </section>

        <section className="card">
          <h2>Why</h2>
          <p className="muted">The data is used only for running the game: for logging in, playing and showing your stats. The legal basis is providing the game service to you.</p>
        </section>

        <section className="card">
          <h2>Where the data is</h2>
          <p className="muted">The server runs on Render and the database on Neon, both in the EU. When the game sends an email to you or your feedback to the maintainer, the email service Brevo, based in France, delivers it and gets the address and the message. The data is not given to anyone else. The game uses no cookies and no outside analytics; your login is kept only in your own browser.</p>
        </section>

        <section className="card">
          <h2>Your rights</h2>
          <p className="muted">You can change your username and profile picture in your profile. You can also permanently delete your account and everything connected to it there, with <b>Delete account</b>. A guest account without a password is deleted by itself when it has not been used for 90 days. In other privacy matters, contact the maintainer.</p>
          <p className="muted">Maintainer: {CONTACT}</p>
        </section>
      </main>
    </div>
  );
}
