// The guide of the trivia show opens by itself once on each device
const STORAGE_KEY = 'bowl-trivia-guide';

export function hasSeenTriviaGuide() {
  try { return localStorage.getItem(STORAGE_KEY) === 'seen'; } catch { return true; }
}

export function markTriviaGuideSeen() {
  try { localStorage.setItem(STORAGE_KEY, 'seen'); } catch { /* private browsing */ }
}
