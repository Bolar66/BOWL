import { isStandalone } from '../constants/install';

// The games that can be played without a connection: Beat the Bowl, and shuffleboard against Otto. Their pages are loaded
// while there still is a connection, and the service worker (public/sw.js) keeps them.

const games = {
  practice: () => import('../pages/Practice'),
  // The room, and the 3D table that it loads by itself
  shuffleboard: () => Promise.all([import('../pages/ShuffleboardRoom'), import('../table/stage')]),
};
export type OfflineGame = keyof typeof games;
export const loadMenu = () => import('./OfflineGames');

// The 3D table is a big download, so it is fetched beforehand only for those who play it or have installed the app
const TABLE_KEY = 'bowl-plays-shuffleboard';
export function rememberTable() {
  try { localStorage.setItem(TABLE_KEY, '1'); } catch { /* private browsing */ }
}
function wantsTable() {
  try { return isStandalone() || localStorage.getItem(TABLE_KEY) !== null; } catch { return false; }
}
export const savesData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

// Something else is loaded first
const PREPARE_AFTER_MS = 6_000;

export function prepareOffline(): () => void {
  const timer = setTimeout(() => { prepare().catch(() => { /* tried again the next time the app is opened */ }); }, PREPARE_AFTER_MS);
  return () => clearTimeout(timer);
}

async function prepare() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || savesData()) return;
  const { active } = await navigator.serviceWorker.ready;
  await Promise.all([loadMenu(), games.practice(), wantsTable() ? games.shuffleboard() : null]);
  // On the first visit the app itself was loaded before the service worker was there to keep it
  const files = performance.getEntriesByType('resource').map(r => new URL(r.name)).filter(u => u.origin === location.origin && u.pathname.startsWith('/assets/'));
  active?.postMessage({ keep: [...new Set(files.map(u => u.pathname))] });
}

let looking = 0;
// A page that is missing is no reason to load the app again (main.tsx)
export const isLooking = () => looking > 0;
// Loads something beforehand. Nobody waits for it, so it does not matter if it fails.
export async function quietly(load: () => Promise<unknown>) {
  looking += 1;
  try { await load(); } catch { /* loaded when it is needed */ } finally { looking -= 1; }
}

// Which of the games are on this device
export async function readyGames(): Promise<OfflineGame[]> {
  looking += 1;
  try {
    const found = await Promise.all((Object.keys(games) as OfflineGame[]).map(game => games[game]().then(() => game, () => null)));
    return found.filter(game => game !== null);
  } finally {
    looking -= 1;
  }
}
