// What's new is shown once per version. Raise the version when something is added: everyone then sees it once
// more.
const WHATS_NEW_VERSION = '2026-12-daily-and-knockout';
const STORAGE_KEY = 'bowl-whats-new';

export function hasUnseenWhatsNew() {
  try { return localStorage.getItem(STORAGE_KEY) !== WHATS_NEW_VERSION; } catch { return false; }
}

export function markWhatsNewSeen() {
  try { localStorage.setItem(STORAGE_KEY, WHATS_NEW_VERSION); } catch { /* private browsing */ }
}
