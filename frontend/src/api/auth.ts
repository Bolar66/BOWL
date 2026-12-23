import { API_URL } from '../config';
import type { User } from '../context/AuthContext';
import { request } from './request';

export interface AuthResponse {
  token: string;
  user: User;
}

export function register(username: string, password: string, email?: string) {
  return request<AuthResponse>('/auth/register', { method: 'POST', body: { username, password, email: email || undefined }, failed: 'Creating the account failed' });
}

export function login(username: string, password: string) {
  return request<AuthResponse>('/auth/login', { method: 'POST', body: { username, password }, failed: 'Logging in failed' });
}

export function playAsGuest(username: string) {
  return request<AuthResponse>('/auth/guest', { method: 'POST', body: { username }, failed: 'Playing as a guest failed' });
}

// Exchanges a valid token for a new one. An AuthError = the token is no longer valid, or the login is too old to go on.
// The name comes along, because it may have been changed on another device.
export function refreshToken(token: string) {
  return request<{ token: string; username?: string }>('/auth/refresh', { method: 'POST', token, failed: 'Renewing the login failed' });
}

// Ends the login on the server, so that no copy of the token works after this. keepalive: the request is sent even if the
// page is closed right away.
export async function endLogin(token: string): Promise<void> {
  await fetch(`${API_URL}/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, keepalive: true });
}

// Requests a reset link with a username or e-mail address
export function requestPasswordReset(identifier: string) {
  return request<{ ok: true; message: string }>('/auth/forgot', { method: 'POST', body: { identifier } });
}

// Verifies an e-mail address with the token from a link (no login needed: the link may open on another
// device)
export function verifyEmail(token: string) {
  return request<{ ok: true; email: string }>('/auth/verify-email', { method: 'POST', body: { token } });
}

// Sets a new password with the token from a reset link
export function resetPassword(token: string, password: string) {
  return request<{ ok: true }>('/auth/reset', { method: 'POST', body: { token, password } });
}
