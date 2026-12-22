import { API_URL } from '../config';
import { AuthError } from './games';

export interface Profile {
  id: number;
  username: string;
  isGuest: boolean;
  avatarEmoji: string | null;
  avatarColor: string | null;
  avatarImage: string | null;
  email: string | null;
  // A new address waiting for its verification link to be opened (the old one stays in use until then)
  pendingEmail: string | null;
  friendCode: string | null;
  bio: string | null;
  bannerImage: string | null;
  createdAt: string;
}

export type StatsRange = 'all' | 'last5' | 'last20' | '30d';

export interface FlagStatRow {
  level: 'tourist' | 'backpacker' | 'globetrotter' | 'lottery';
  games: number;
  multiGames: number;
  wins: number;
  correct: number;
  half: number;
  questions: number;
  avgAnswerMs: number | null;
  bestSolo: number | null;
}

export interface TriviaStatRow {
  // The number of questions of the solo games in this row; null for the games with friends
  soloCount: number | null;
  games: number;
  wins: number;
  correct: number;
  questions: number;
  answered: number;
  answerMs: number;
  best: number;
}

export interface SymbolStat {
  symbol: string;
  count: number;
  wins: number;
  losses: number;
  draws: number;
  decided: number;
}

export interface RecentGame {
  id: number;
  vsBots: boolean;
  playedAt: string;
  mode: 'classic' | 'extended';
  winsRequired: number;
  myWins: number;
  won: boolean;
  winner: string | null;
}

export interface GameStatRow {
  mode: 'classic' | 'extended';
  vsBots: boolean;
  games: number;
  wins: number;
  roundWins: number;
}

export interface OpponentRow {
  mode: 'classic' | 'extended';
  username: string;
  games: number;
  wins: number;
}

// Rows by game mode and type of opponent; the profile page filters and adds them up
export interface ProfileStats {
  range: StatsRange;
  games: GameStatRow[];
  symbols: (SymbolStat & { mode: 'classic' | 'extended'; vsBots: boolean })[];
  recent: RecentGame[];
  opponents: OpponentRow[];
}

async function request<T>(token: string, path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`${API_URL}/profile${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  // 401 = the login is no longer valid (expired, revoked, or the account was deleted). 403 = not allowed to
  // do this (e.g. a wrong current password), in which case the server's message is shown.
  if (res.status === 401) throw new AuthError('Your login has expired. Please log in again.');
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

export function getMyProfile(token: string, range: StatsRange = 'all') {
  return request<{ profile: Profile; stats: ProfileStats; flagStats: FlagStatRow[]; triviaStats: TriviaStatRow[] }>(token, `/me?range=${range}`);
}

export function regenerateFriendCode(token: string) {
  return request<{ friendCode: string }>(token, '/friend-code', 'POST');
}

export type ProfileChanges = Partial<Pick<Profile, 'username' | 'avatarEmoji' | 'avatarColor' | 'avatarImage' | 'email' | 'bio' | 'bannerImage'>>
  & { currentPassword?: string };

// Changing the e-mail address needs the current password (except for guests)
export function updateMyProfile(token: string, changes: ProfileChanges) {
  return request<{ profile: Profile; token: string }>(token, '/me', 'PATCH', changes);
}

// Deleting the account needs the current password (except for guests)
export function deleteMyAccount(token: string, currentPassword?: string) {
  return request<{ ok: true }>(token, '/me', 'DELETE', { currentPassword });
}

// Changing the password logs out the other devices; this device gets a new token
export function setPassword(token: string, password: string, currentPassword?: string) {
  return request<{ profile: Profile; token: string }>(token, '/password', 'POST', { password, currentPassword });
}
