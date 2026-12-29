import type { FiftyTwoStats, FlagStatRow, HoldemStats, LastCardStats, ProfileStats, StatsRange, TriviaStatRow } from './profile';
import { request } from './request';

export interface FriendUser {
  id: number;
  username: string;
  avatarEmoji: string | null;
  avatarColor: string | null;
  avatarImage: string | null;
}

export type Presence = 'offline' | 'online' | 'playing';
export type Relation = 'none' | 'friends' | 'outgoing' | 'incoming' | 'self';

export interface FriendLists {
  friends: (FriendUser & { presence: Presence })[];
  incoming: FriendUser[];
  outgoing: FriendUser[];
}

export interface PublicProfile extends FriendUser {
  bio: string | null;
  bannerImage: string | null;
  createdAt: string;
  presence: Presence;
}

export interface HeadToHead {
  games: number;
  myWins: number;
  theirWins: number;
}

const call = <T>(token: string, path: string, method: 'GET' | 'POST' | 'DELETE' = 'GET', body?: unknown) =>
  request<T>(`/friends${path}`, { token, method, body });

export function getFriends(token: string) {
  return call<FriendLists>(token, '');
}

export function lookupFriendCode(token: string, code: string) {
  return call<{ user: FriendUser; relation: Relation }>(token, `/lookup/${encodeURIComponent(code)}`);
}

export function sendFriendRequest(token: string, code: string) {
  return call<{ relation: Relation }>(token, '/requests', 'POST', { code });
}

export function acceptFriendRequest(token: string, userId: number) {
  return call<{ ok: true }>(token, `/requests/${userId}/accept`, 'POST');
}

// Declines a request, cancels an own request or removes a friend
export function removeFriend(token: string, userId: number) {
  return call<{ ok: true }>(token, `/${userId}`, 'DELETE');
}

export function getFriendProfile(token: string, userId: number, range: StatsRange) {
  return call<{
    profile: PublicProfile; stats: ProfileStats; headToHead: HeadToHead;
    flagStats: FlagStatRow[]; flagHeadToHead: HeadToHead; triviaStats: TriviaStatRow[]; triviaHeadToHead: HeadToHead;
    // Missing while an older server is still running
    lastCardStats?: LastCardStats; lastCardHeadToHead?: HeadToHead; fiftyTwoStats?: FiftyTwoStats; fiftyTwoHeadToHead?: HeadToHead; holdemStats?: HoldemStats; holdemHeadToHead?: HeadToHead;
  }>(token, `/${userId}/profile?range=${range}`);
}

// Where the invite was shown. An invite right after another one is not sent, so nothing is told of it.
export type Reached = 'app' | 'phone' | 'nowhere';

export function inviteFriend(token: string, userId: number, roomCode: string) {
  return call<{ ok: true; throttled?: boolean; reached?: Reached }>(token, `/${userId}/invite`, 'POST', { roomCode });
}

// A friend code is shown as K7M-4QX
export function formatFriendCode(code: string) {
  return `${code.slice(0, 3)}-${code.slice(3)}`;
}
