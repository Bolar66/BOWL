// A guide for those who moved to the new address: shown once to those whose login moved from the old address
// (src/constants/handoff.ts marks it).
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
