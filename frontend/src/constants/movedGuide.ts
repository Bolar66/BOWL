// Ohje uuteen osoitteeseen muuttaneille: näytetään kerran niille, joiden kirjautuminen siirtyi
// vanhasta osoitteesta (src/constants/handoff.ts merkitsee sen).
const STORAGE_KEY = 'bowl-moved-guide';

export function markMovedGuidePending() {
  try { localStorage.setItem(STORAGE_KEY, 'pending'); } catch { /* yksityinen selaus */ }
}

export function shouldShowMovedGuide() {
  try { return localStorage.getItem(STORAGE_KEY) === 'pending'; } catch { return false; }
}

export function markMovedGuideSeen() {
  try { localStorage.setItem(STORAGE_KEY, 'seen'); } catch { /* yksityinen selaus */ }
}
