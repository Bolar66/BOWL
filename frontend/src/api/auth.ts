import { API_URL } from '../config';
import type { User } from '../context/AuthContext';
import { AuthError } from './games';

export interface AuthResponse {
  token: string;
  user: User;
}

export async function register(username: string, password: string, email?: string): Promise<AuthResponse> {
  const res = await fetch(`${API_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, email: email || undefined }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Rekisteröinti epäonnistui');
  }
  return data;
}

export async function login(username: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Kirjautuminen epäonnistui');
  }
  return data;
}
export async function playAsGuest(username: string): Promise<AuthResponse> {
  const res = await fetch(`${API_URL}/auth/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Vieraana pelaaminen epäonnistui');
  }
  return data;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Jokin meni pieleen');
  return data;
}

// Vaihtaa voimassa olevan tunnisteen uuteen (7 päivää eteenpäin). 401 = tunniste ei enää kelpaa.
export async function refreshToken(token: string): Promise<string> {
  const res = await fetch(`${API_URL}/auth/refresh`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new AuthError('Kirjautuminen on vanhentunut, kirjaudu uudelleen');
  if (!res.ok) throw new Error('Tunnisteen uusinta epäonnistui');
  const data: { token: string } = await res.json();
  return data.token;
}

// Palautuslinkin pyyntö nimimerkillä tai sähköpostilla
export function requestPasswordReset(identifier: string) {
  return postJson<{ ok: true; message: string }>('/auth/forgot', { identifier });
}

// Sähköpostin vahvistus linkin tunnisteella (ei vaadi kirjautumista: linkki voi aueta eri laitteella)
export function verifyEmail(token: string) {
  return postJson<{ ok: true; email: string }>('/auth/verify-email', { token });
}

// Uuden salasanan asetus palautuslinkin tunnisteella
export function resetPassword(token: string, password: string) {
  return postJson<{ ok: true }>('/auth/reset', { token, password });
}
