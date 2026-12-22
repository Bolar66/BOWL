import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { usePageTitle } from '../hooks/usePageTitle';
import './Lobby.css';
import './Profile.css';

// Update when the terms of use change
const TERMS_UPDATED = '21.12.2026';

export default function About() {
  const navigate = useNavigate();
  usePageTitle('Tietoa ja käyttöehdot');

  return (
    <div className="lobby-page">
      <header className="topbar">
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="Takaisin"><Icon name="back" size={22} /></button>
      </header>

      <main className="lobby-main privacy">
        <h1>Tietoa ja käyttöehdot</h1>
        <p className="muted">BOWL on ilmainen harrastusprojekti: pelejä kavereiden kanssa, ei mainoksia eikä maksuja.</p>

        <section className="card">
          <h2>Käyttöehdot</h2>
          <ul>
            <li><b>Käyttäydy asiallisesti.</b> Nimimerkki, profiilikuva, bio ja chat-viestit eivät saa olla loukkaavia, häiritseviä tai laittomia, eikä toiseksi henkilöksi saa tekeytyä.</li>
            <li><b>Pelaa reilusti.</b> Älä huijaa, älä käytä automaattisia työkaluja pelaamiseen äläkä yritä kuormittaa tai murtaa palvelua.</li>
            <li><b>Ikäraja:</b> alle 13-vuotias voi käyttää palvelua vain huoltajan luvalla.</li>
            <li><b>Ylläpitäjä voi</b> poistaa sopimatonta sisältöä ja sulkea tilin, joka rikkoo näitä ehtoja.</li>
            <li><b>Ei takuita.</b> Palvelu tarjotaan sellaisenaan. Se voi olla välillä poissa käytöstä, muuttua tai loppua, ja tilastot voivat kadota.</li>
            <li><b>Voit lopettaa milloin tahansa</b> poistamalla tilisi kohdasta Profiili → Poista tili.</li>
          </ul>
          <p className="muted">
            Henkilötietojen käsittely kerrotaan <Link to="/tietosuoja">tietosuojaselosteessa</Link>. Ehtoja päivitetty {TERMS_UPDATED}.
          </p>
        </section>

        <section className="card">
          <h2>Tekijät ja lisenssit</h2>
          <ul>
            <li>
              <b>Liput:</b>{' '}
              <a href="https://github.com/lipis/flag-icons" target="_blank" rel="noreferrer">flag-icons</a>,
              © 2013 Panayiotis Lipiridis, MIT-lisenssi.
            </li>
            <li>
              <b>Musiikki:</b> “Lofi again” (omfgdude) ja “Kuia” (cinameng / James Gargette), CC0,{' '}
              <a href="https://opengameart.org" target="_blank" rel="noreferrer">OpenGameArt.org</a>.
            </li>
            <li>
              <b>Äänitehosteet:</b> aplodit ja hurraukset, CC0,{' '}
              <a href="https://opengameart.org" target="_blank" rel="noreferrer">OpenGameArt.org</a>.
            </li>
            <li><b>Fontit:</b> Inter ja Space Grotesk, SIL Open Font License.</li>
          </ul>
          <p className="muted">Kiitos tekijöille!</p>
        </section>
      </main>
    </div>
  );
}
