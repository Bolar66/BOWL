import { useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { usePageTitle } from '../hooks/usePageTitle';
import './Lobby.css';
import './Profile.css';

// The maintainer's contact details for the privacy page (GDPR requires the contact details of the controller)
const CONTACT = 'Ville Kantonen, villekkantonen@gmail.com';

export default function Privacy() {
  const navigate = useNavigate();
  usePageTitle('Tietosuojaseloste');

  return (
    <div className="lobby-page">
      <header className="topbar">
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="Takaisin"><Icon name="back" size={22} /></button>
      </header>

      <main className="lobby-main privacy">
        <h1>Tietosuojaseloste</h1>
        <p className="muted">Lyhyesti: tallennamme vain sen, mitä peli tarvitsee toimiakseen. Ei mainoksia, ei seurantaa.</p>

        <section className="card">
          <h2>Mitä tietoja tallennetaan</h2>
          <ul>
            <li><b>Nimimerkki</b> ja, jos olet luonut tunnuksen, <b>salasana</b> salattuna (bcrypt). Salasanaa ei voi lukea selväkielisenä.</li>
            <li><b>Sähköposti</b>, jos lisäät sen: käytetään vain salasanan palautukseen, eikä se näy muille. Uusi osoite otetaan käyttöön vasta, kun avaat siihen lähetetyn vahvistuslinkin; vahvistamaton osoite poistetaan vuorokauden kuluttua.</li>
            <li><b>Profiilikuva</b>, jos lisäät sellaisen (emoji, väri tai oma kuva).</li>
            <li><b>Pelitiedot:</b> pelatut pelit, kierrosten valinnat ja niistä lasketut tilastot.</li>
            <li><b>Kaverit:</b> kaverikoodisi, kaverisuhteet ja -pyynnöt. Kaverisi näkevät julkisen profiilisi (bio, taustakuva, tilastot) ja sen, oletko paikalla tai pelissä.</li>
            <li><b>Ilmoitukset</b>, jos otat ne käyttöön: selaimen ilmoitustilaus, jolla pelikutsut ja kaveripyynnöt toimitetaan puhelimeesi. Voit poistaa ne käytöstä milloin tahansa.</li>
            <li><b>Palaute</b>, jos lähetät sellaisen: viesti, nimimerkkisi sekä selaimen ja laitteen tyyppi vikojen selvittämistä varten.</li>
            <li><b>Tietoturvaloki:</b> epäonnistuneet kirjautumiset sekä salasanan, sähköpostin ja tilin muutokset tilin suojaamiseksi väärinkäytöltä. IP-osoitteesta tallennetaan vain salattu tiiviste, josta osoitetta ei voi lukea. Merkinnät poistetaan 90 päivän kuluttua.</li>
            <li><b>Käyttömäärät:</b> palvelin laskee päivittäin, montako peliä aloitetaan ja pelataan loppuun ja montako tunnusta luodaan. Luvut ovat pelkkiä summia, eikä niistä näe, kuka pelasi.</li>
          </ul>
          <p className="muted">Nimimerkkisi ja profiilikuvasi näkyvät muille pelaajille samassa huoneessa.</p>
        </section>

        <section className="card">
          <h2>Miksi</h2>
          <p className="muted">Tietoja käytetään vain pelin toteuttamiseen: kirjautumiseen, peliin ja omien tilastojesi näyttämiseen. Käsittelyn peruste on pelipalvelun tarjoaminen sinulle.</p>
        </section>

        <section className="card">
          <h2>Missä tiedot ovat</h2>
          <p className="muted">Palvelin toimii Render-palvelussa ja tietokanta Neon-palvelussa EU:n alueella. Tietoja ei luovuteta muille. Peli ei käytä evästeitä eikä ulkopuolisia analytiikkapalveluja; kirjautuminen säilytetään vain omassa selaimessasi.</p>
        </section>

        <section className="card">
          <h2>Oikeutesi</h2>
          <p className="muted">Voit muokata nimimerkkiäsi ja profiilikuvaasi profiilissa. Voit poistaa tilisi ja kaikki siihen liittyvät tiedot pysyvästi kohdasta <b>Profiili → Poista tili</b>. Muissa tietosuoja-asioissa ota yhteyttä ylläpitäjään.</p>
          <p className="muted">Ylläpitäjä: {CONTACT}</p>
        </section>
      </main>
    </div>
  );
}
