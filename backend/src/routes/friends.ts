import { Router, Response } from 'express';
import { createRequest, pausedUntil, removeFriendship } from '../db/friendRequests';
import { pool } from '../db/pool';
import { GUEST_PASSWORD_MARKER } from '../auth/passwords';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { normalizeFriendCode } from '../utils/friendCode';
import { parseRoomCode, parseUserId } from '../utils/validation';
import { allowInvite } from '../realtime/inviteGuard';
import { emitToUser, findRoomGame, getPresence, isOnline } from '../realtime/presence';
import { sendPush } from '../utils/push';
import { getFiftyTwoStats, getFlagStats, getHeadToHead, getHoldemStats, getLastCardStats, getPlacedHeadToHead, getTriviaStats, getUserStats, parseRange } from '../db/statsQueries';
import { isUniqueViolation } from '../utils/errors';
import { logger } from '../utils/logger';

const router = Router();
const DAY_SECONDS = 24 * 60 * 60;
// The friends hardly wait in the room longer than this
const INVITE_SECONDS = 15 * 60;

router.use(authenticateToken);
// Against guessing codes: searches and requests are limited
const lookupLimit = rateLimit({ name: 'friend-lookup', windowMs: 60 * 1000, max: 20, message: 'Too many searches. Wait a moment.' });

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  avatar_emoji: string | null;
  avatar_color: string | null;
  avatar_image: string | null;
}

function publicUser(row: UserRow) {
  return {
    id: row.id,
    username: row.username,
    avatarEmoji: row.avatar_emoji,
    avatarColor: row.avatar_color,
    avatarImage: row.avatar_image,
  };
}

async function loadUser(userId: number): Promise<UserRow | null> {
  const result = await pool.query(
    'SELECT id, username, password_hash, avatar_emoji, avatar_color, avatar_image FROM users WHERE id = $1',
    [userId]
  );
  return result.rows[0] ?? null;
}

// Friends are only for registered accounts: a guest account disappears with the browser data
async function requireAccount(req: AuthRequest, res: Response): Promise<UserRow | null> {
  const me = await loadUser(req.userId!);
  if (!me) { res.status(404).json({ error: 'User not found' }); return null; }
  if (me.password_hash === GUEST_PASSWORD_MARKER) {
    res.status(403).json({ error: 'Friends need an account. Add a password in your profile.' });
    return null;
  }
  return me;
}

interface FriendshipRow {
  id: number;
  requester_id: number;
  addressee_id: number;
  status: 'pending' | 'accepted';
}

async function getFriendship(a: number, b: number): Promise<FriendshipRow | null> {
  const result = await pool.query(
    `SELECT id, requester_id, addressee_id, status FROM friendships
      WHERE LEAST(requester_id, addressee_id) = LEAST($1::int, $2::int)
        AND GREATEST(requester_id, addressee_id) = GREATEST($1::int, $2::int)`,
    [a, b]
  );
  return result.rows[0] ?? null;
}

function relationFor(meId: number, friendship: FriendshipRow | null): 'none' | 'friends' | 'outgoing' | 'incoming' {
  if (!friendship) return 'none';
  if (friendship.status === 'accepted') return 'friends';
  return friendship.requester_id === meId ? 'outgoing' : 'incoming';
}

// The friend list, received and sent requests, and which friends are online
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT f.id AS friendship_id, f.status, f.requester_id, f.created_at,
              u.id, u.username, u.password_hash, u.avatar_emoji, u.avatar_color, u.avatar_image
         FROM friendships f
         JOIN users u ON u.id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
        WHERE f.requester_id = $1 OR f.addressee_id = $1
        ORDER BY u.username`,
      [req.userId]
    );
    const friends = [];
    const incoming = [];
    const outgoing = [];
    for (const row of result.rows) {
      const entry = { ...publicUser(row), friendshipId: row.friendship_id };
      if (row.status === 'accepted') friends.push({ ...entry, presence: getPresence(row.id) });
      else if (row.requester_id === req.userId) outgoing.push(entry);
      else incoming.push(entry);
    }
    // Friends who are online come first
    const order = { playing: 0, online: 1, offline: 2 };
    friends.sort((a, b) => order[a.presence] - order[b.presence]);
    res.json({ friends, incoming, outgoing });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// Search by friend code: shows only the username and profile picture
router.get('/lookup/:code', lookupLimit, async (req: AuthRequest, res: Response) => {
  const code = normalizeFriendCode(req.params.code);
  if (!code) return res.status(400).json({ error: 'A friend code has 6 characters, such as K7M-4QX' });
  try {
    const result = await pool.query(
      'SELECT id, username, password_hash, avatar_emoji, avatar_color, avatar_image FROM users WHERE friend_code = $1',
      [code]
    );
    const row = result.rows[0];
    if (!row || row.password_hash === GUEST_PASSWORD_MARKER) return res.status(404).json({ error: 'No player found with this code' });
    if (row.id === req.userId) return res.json({ user: publicUser(row), relation: 'self' });
    const friendship = await getFriendship(req.userId!, row.id);
    res.json({ user: publicUser(row), relation: relationFor(req.userId!, friendship) });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// A friend request by code. If the other person has already asked you, the request is accepted directly.
router.post('/requests', lookupLimit, async (req: AuthRequest, res: Response) => {
  const code = normalizeFriendCode(req.body?.code);
  if (!code) return res.status(400).json({ error: 'Invalid friend code' });
  try {
    const me = await requireAccount(req, res);
    if (!me) return;
    const target = (await pool.query('SELECT id, password_hash FROM users WHERE friend_code = $1', [code])).rows[0];
    if (!target || target.password_hash === GUEST_PASSWORD_MARKER) return res.status(404).json({ error: 'No player found with this code' });
    if (target.id === me.id) return res.status(400).json({ error: 'You can’t add yourself as a friend' });

    const existing = await getFriendship(me.id, target.id);
    const relation = relationFor(me.id, existing);
    if (relation === 'friends') return res.json({ relation });
    if (relation === 'outgoing') return res.json({ relation });
    if (relation === 'incoming' && existing) {
      await pool.query("UPDATE friendships SET status = 'accepted', accepted_at = now() WHERE id = $1", [existing.id]);
      notifyAccepted(me, target.id);
      return res.json({ relation: 'friends' });
    }

    const until = await pausedUntil(me.id, target.id);
    if (until) {
      const day = until.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Europe/Helsinki' });
      return res.status(409).json({ error: `You asked this player not long ago. You can ask again on ${day}.` });
    }
    if (!(await createRequest(me.id, target.id))) {
      emitToUser(target.id, 'friends:changed', {});
      return res.json({ relation: 'outgoing' });
    }
    emitToUser(target.id, 'friends:request', { from: publicUser(me) });
    sendPush(target.id, {
      title: 'New friend request',
      body: `${me.username} wants to be your friend`,
      url: '/friends',
      tag: `friend-request-${me.id}`,
    }, { keepSeconds: DAY_SECONDS }).catch(err => logger.error({ err }, 'sending the notification failed'));
    res.json({ relation: 'outgoing' });
  } catch (err) {
    if (isUniqueViolation(err)) return res.json({ relation: 'outgoing' }); // a duplicate request at the same time
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

function notifyAccepted(me: UserRow, requesterId: number) {
  emitToUser(requesterId, 'friends:accepted', { by: publicUser(me) });
  sendPush(requesterId, {
    title: 'Friend request accepted',
    body: `${me.username} accepted your friend request`,
    url: '/friends',
    tag: `friend-accepted-${me.id}`,
  }, { keepSeconds: DAY_SECONDS }).catch(err => logger.error({ err }, 'sending the notification failed'));
}

// Accepting a received request
router.post('/requests/:userId/accept', async (req: AuthRequest, res: Response) => {
  const otherId = parseUserId(req.params.userId);
  if (!otherId) return res.status(400).json({ error: 'Invalid request' });
  try {
    const me = await requireAccount(req, res);
    if (!me) return;
    const result = await pool.query(
      `UPDATE friendships SET status = 'accepted', accepted_at = now()
        WHERE requester_id = $1 AND addressee_id = $2 AND status = 'pending' RETURNING id`,
      [otherId, me.id]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Request not found' });
    notifyAccepted(me, otherId);
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// Declining a request, cancelling your own request or removing a friend
router.delete('/:userId', async (req: AuthRequest, res: Response) => {
  const otherId = parseUserId(req.params.userId);
  if (!otherId) return res.status(400).json({ error: 'Invalid request' });
  try {
    // A stranger is not told: otherwise anyone could make the apps of all users fetch their friends again and again
    if (await removeFriendship(req.userId!, otherId)) emitToUser(otherId, 'friends:changed', {});
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// A friend's public profile and statistics (?range=all|last5|last20|30d), visible to friends only
router.get('/:userId/profile', async (req: AuthRequest, res: Response) => {
  const otherId = parseUserId(req.params.userId);
  if (!otherId) return res.status(400).json({ error: 'Invalid request' });
  try {
    const friendship = await getFriendship(req.userId!, otherId);
    if (relationFor(req.userId!, friendship) !== 'friends') {
      return res.status(403).json({ error: 'Only friends can see this profile' });
    }
    const result = await pool.query(
      'SELECT id, username, avatar_emoji, avatar_color, avatar_image, bio, banner_image, created_at FROM users WHERE id = $1',
      [otherId]
    );
    const row = result.rows[0];
    if (!row) return res.status(404).json({ error: 'Player not found' });
    const range = parseRange(req.query.range);
    const [stats, headToHead, flagStats, flagHeadToHead, triviaStats, triviaHeadToHead, lastCardStats, lastCardHeadToHead, fiftyTwoStats, fiftyTwoHeadToHead, holdemStats, holdemHeadToHead] = await Promise.all([
      getUserStats(otherId, range, { includeOpponents: false }),
      getHeadToHead(req.userId!, otherId),
      getFlagStats(otherId, range),
      getPlacedHeadToHead('flag', req.userId!, otherId),
      getTriviaStats(otherId, range),
      getPlacedHeadToHead('trivia', req.userId!, otherId),
      getLastCardStats(otherId, range),
      getPlacedHeadToHead('last_card', req.userId!, otherId),
      getFiftyTwoStats(otherId, range),
      getPlacedHeadToHead('fifty_two', req.userId!, otherId),
      getHoldemStats(otherId, range),
      getPlacedHeadToHead('holdem', req.userId!, otherId),
    ]);
    res.json({
      profile: { ...publicUser(row), bio: row.bio, bannerImage: row.banner_image, createdAt: row.created_at, presence: getPresence(otherId) },
      stats,
      headToHead,
      flagStats,
      flagHeadToHead,
      triviaStats,
      triviaHeadToHead,
      lastCardStats,
      lastCardHeadToHead,
      fiftyTwoStats,
      fiftyTwoHeadToHead,
      holdemStats,
      holdemHeadToHead,
    });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// A game invite to a friend: the sender must be in the room
router.post('/:userId/invite', async (req: AuthRequest, res: Response) => {
  const otherId = parseUserId(req.params.userId);
  const roomCode = parseRoomCode(req.body?.roomCode);
  if (!otherId || !roomCode) return res.status(400).json({ error: 'Invalid invite' });
  try {
    const friendship = await getFriendship(req.userId!, otherId);
    if (relationFor(req.userId!, friendship) !== 'friends') return res.status(403).json({ error: 'You can only invite friends' });
    const game = findRoomGame(req.userId!, roomCode);
    if (!game) return res.status(400).json({ error: 'Join the room first' });

    if (!allowInvite(req.userId!, otherId, roomCode)) return res.json({ ok: true, throttled: true });

    const me = await loadUser(req.userId!);
    if (!me) return res.status(404).json({ error: 'User not found' });
    emitToUser(otherId, 'invite', { from: publicUser(me), roomCode, game: game.name, path: game.path });
    const sent = sendPush(otherId, {
      title: 'Game invite',
      body: `${me.username} invites you to play ${game.name}`,
      url: game.path,
      tag: `invite-${me.id}`,
    }, { keepSeconds: INVITE_SECONDS }).catch(err => { logger.error({ err }, 'sending the notification failed'); return 0; });
    // The player who waits in the room is told if the invite reached nobody, so that they can send the link instead
    const reached = isOnline(otherId) ? 'app' : (await sent) > 0 ? 'phone' : 'nowhere';
    res.json({ ok: true, reached });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

export default router;
