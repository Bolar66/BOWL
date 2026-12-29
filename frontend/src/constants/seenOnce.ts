// Something that opens by itself once on each device, such as the guide of a game
export const seenOnce = (key: string) => ({
  seen() {
    try { return localStorage.getItem(key) === 'seen'; } catch { return true; }
  },
  mark() {
    try { localStorage.setItem(key, 'seen'); } catch { /* private browsing */ }
  },
});
