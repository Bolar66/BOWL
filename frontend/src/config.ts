// The address of the server. Empty = the same address the page was loaded from (in development the Vite proxy
// sends /api and /socket.io requests to the backend). In production the frontend has its own address and
// VITE_SERVER_URL tells the address of the API (e.g. https://kpsl-peli.onrender.com).
export const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? '';
export const API_URL = `${SERVER_URL}/api`;

// Paths given by the server (e.g. flag images /api/flags/img/…) are fetched from the address of the API
export function apiAsset<T extends string | undefined>(path: T): T {
  return (path?.startsWith('/api/') ? `${SERVER_URL}${path}` : path) as T;
}
