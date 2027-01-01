import type { TriviaGame } from '../../../shared/trivia';
import { request } from './request';

export interface Profile {
  id: number;
  username: string;
  isGuest: boolean;
  avatarEmoji: string | null;
  avatarColor: string | null;
  avatarImage: string | null;
  // The look of the player's puppet as a code (shared/puppet.ts). Missing while an older server is still running.
  puppet?: string | null;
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
  game: TriviaGame;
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

// Last Card: all games, and the ones against people apart
export interface LastCardStats { games: number; wins: number; friendGames: number; friendWins: number; rounds: number; roundsWon: number }
// 52: a hand is won in a poker round or at the end of a deal
export interface FiftyTwoStats { games: number; wins: number; friendGames: number; friendWins: number; deals: number; points: number; handsWon: number; tricksWon: number }
// Texas hold'em: how many hands were played, and the pots that were won
export interface HoldemStats { games: number; wins: number; friendGames: number; friendWins: number; hands: number; potsWon: number; biggestPot: number }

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
// Knockout cups: how many were played and won, and how well the player guessed the matches of the others
export interface KnockoutStat { cups: number; won: number; guesses: number; right: number }

export interface ProfileStats {
  range: StatsRange;
  // Missing while an older server is still running
  knockout?: KnockoutStat;
  games: GameStatRow[];
  symbols: (SymbolStat & { mode: 'classic' | 'extended'; vsBots: boolean })[];
  recent: RecentGame[];
  opponents: OpponentRow[];
}

const call = <T>(token: string, path: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET', body?: unknown) =>
  request<T>(`/profile${path}`, { token, method, body });

export function getMyProfile(token: string, range: StatsRange = 'all') {
  return call<{ profile: Profile; stats: ProfileStats; flagStats: FlagStatRow[]; triviaStats: TriviaStatRow[]; lastCardStats?: LastCardStats; fiftyTwoStats?: FiftyTwoStats; holdemStats?: HoldemStats }>(token, `/me?range=${range}`);
}

export function regenerateFriendCode(token: string) {
  return call<{ friendCode: string }>(token, '/friend-code', 'POST');
}

export type ProfileChanges = Partial<Pick<Profile, 'username' | 'avatarEmoji' | 'avatarColor' | 'avatarImage' | 'puppet' | 'email' | 'bio' | 'bannerImage'>>
  & { currentPassword?: string };

// Changing the e-mail address needs the current password (except for guests)
export function updateMyProfile(token: string, changes: ProfileChanges) {
  return call<{ profile: Profile; token: string }>(token, '/me', 'PATCH', changes);
}

// The confirmation link once more, to the address that is waiting for it
export function resendVerification(token: string) {
  return call<{ ok: true }>(token, '/email/resend', 'POST');
}

// Deleting the account needs the current password (except for guests)
export function deleteMyAccount(token: string, currentPassword?: string) {
  return call<{ ok: true }>(token, '/me', 'DELETE', { currentPassword });
}

// Changing the password logs out the other devices; this device gets a new token
export function setPassword(token: string, password: string, currentPassword?: string) {
  return call<{ profile: Profile; token: string }>(token, '/password', 'POST', { password, currentPassword });
}
