import { pool } from './pool';

// A friend request reaches the other player's phone, so it must not become a way to disturb somebody:
// - after a declined request the same player can ask again in 30 days. The one who declined can ask them at any time.
// - cancelling and asking again does not send a new notification on the same day.
const PAUSE_DAYS = 30;

// Until when the player has to wait before asking the other one again, or null
export async function pausedUntil(requesterId: number, addresseeId: number): Promise<Date | null> {
  const { rows } = await pool.query<{ until: Date }>(
    `SELECT declined_at + make_interval(days => $3) AS until FROM friend_requests
      WHERE requester_id = $1 AND addressee_id = $2 AND declined_at > now() - make_interval(days => $3)`,
    [requesterId, addresseeId, PAUSE_DAYS]
  );
  return rows[0]?.until ?? null;
}

// Makes the request. Returns whether the other player should be told about it.
export async function createRequest(requesterId: number, addresseeId: number): Promise<boolean> {
  const { rowCount } = await pool.query(
    `WITH request AS (INSERT INTO friendships (requester_id, addressee_id) VALUES ($1, $2) RETURNING requester_id, addressee_id)
     INSERT INTO friend_requests AS f (requester_id, addressee_id) SELECT requester_id, addressee_id FROM request
     ON CONFLICT (requester_id, addressee_id) DO UPDATE SET told_at = now(), declined_at = NULL
      WHERE f.told_at < now() - interval '1 day'
     RETURNING 1`,
    [requesterId, addresseeId]
  );
  return rowCount === 1;
}

// Declining a request, cancelling an own request or removing a friend. Only a declined request is remembered. Returns whether
// there was something to remove.
export async function removeFriendship(userId: number, otherId: number): Promise<boolean> {
  const { rowCount } = await pool.query(
    `WITH gone AS (
       DELETE FROM friendships
        WHERE LEAST(requester_id, addressee_id) = LEAST($1::int, $2::int)
          AND GREATEST(requester_id, addressee_id) = GREATEST($1::int, $2::int)
       RETURNING requester_id, addressee_id, status
     ), declined AS (
       INSERT INTO friend_requests (requester_id, addressee_id, declined_at)
       SELECT requester_id, addressee_id, now() FROM gone WHERE status = 'pending' AND addressee_id = $1
       ON CONFLICT (requester_id, addressee_id) DO UPDATE SET declined_at = now()
     )
     SELECT 1 FROM gone`,
    [userId, otherId]
  );
  return rowCount === 1;
}

export async function purgeOldRequests(): Promise<void> {
  await pool.query('DELETE FROM friend_requests WHERE GREATEST(told_at, declined_at) < now() - make_interval(days => $1)', [PAUSE_DAYS]);
}
