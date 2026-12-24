// First: the login and settings moved from the old address are stored before the theme, sound and login are
// read from storage (modules run in the order they are imported)
import './constants/handoff';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import App from './App';
import { setupInstall } from './constants/install';
import { watchFaults } from './monitoring/faults';
import { isLooking } from './offline/ready';
import './constants/theme';
// The fonts are loaded from our own server (not Google's servers → no IP addresses sent to a third party)
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';
import './index.css';

watchFaults();
setupInstall();

// After a new release, the old page files of a tab that was left open have been removed from the server. If
// loading a page fails for that reason, the app is reloaded once to the latest version.
window.addEventListener('vite:preloadError', (event) => {
  if (isLooking() || !navigator.onLine) return;
  // At most once in half a minute, so that a broken connection does not reload the page in a loop
  const last = Number(sessionStorage.getItem('reloadedForUpdateAt') ?? 0);
  if (Date.now() - last < 30_000) return;
  sessionStorage.setItem('reloadedForUpdateAt', String(Date.now()));
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* The device's "reduce motion" setting also applies to framer-motion animations (CSS animations
        already follow it in index.css): movement is removed, fades stay */}
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>
);
