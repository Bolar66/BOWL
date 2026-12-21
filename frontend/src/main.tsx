// Ensimmäisenä: vanhasta osoitteesta siirretty kirjautuminen ja asetukset tallennetaan ennen kuin
// teema, äänet ja kirjautuminen luetaan muistista (moduulit ajetaan tuontijärjestyksessä)
import './constants/handoff';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import App from './App';
import { setupInstall } from './constants/install';
import './constants/theme';
// Fontit ladataan omalta palvelimelta (ei Googlen palvelimilta → ei IP-osoitteiden siirtoa kolmannelle osapuolelle)
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';
import './index.css';

setupInstall();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Laitteen "vähennä liikettä" -asetus koskee myös framer-motionin animaatioita
        (CSS-animaatiot noudattavat sitä jo index.css:ssä): liike pois, häivytykset säilyvät */}
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>
);
