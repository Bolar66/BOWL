// Palvelimen osoite. Tyhjä = sama osoite kuin mistä sivu ladattiin
// (kehityksessä Viten proxy ohjaa /api- ja /socket.io-pyynnöt backendille).
// Julkaisussa frontend on omassa osoitteessaan ja VITE_SERVER_URL kertoo API:n osoitteen
// (esim. https://kpsl-peli.onrender.com).
export const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? '';
export const API_URL = `${SERVER_URL}/api`;

// Palvelimen antamat polut (esim. lippukuvat /api/flags/img/…) haetaan API:n osoitteesta
export function apiAsset<T extends string | undefined>(path: T): T {
  return (path?.startsWith('/api/') ? `${SERVER_URL}${path}` : path) as T;
}
