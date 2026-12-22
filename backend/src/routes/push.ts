import { Router, Response } from 'express';
import { pool } from '../db/pool';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { getPublicKey } from '../utils/push';
import { isAllowedPushEndpoint } from '../utils/pushEndpoint';

const router = Router();
const MAX_SUBSCRIPTIONS_PER_USER = 10;

// The public key the browser uses to create a subscription (null = notifications are not set up on the
// server)
router.get('/key', (_req, res) => {
  res.json({ publicKey: getPublicKey() });
});

// Stores a device's subscription. The same device (endpoint) always moves to whoever logged in last.
router.post('/subscribe', authenticateToken, async (req: AuthRequest, res: Response) => {
  const sub = req.body?.subscription;
  const endpoint = sub?.endpoint;
  const p256dh = sub?.keys?.p256dh;
  const auth = sub?.keys?.auth;
  // The address must belong to a browser vendor's push service (against SSRF, see utils/pushEndpoint.ts)
  const valid = isAllowedPushEndpoint(endpoint)
    && typeof p256dh === 'string' && p256dh.length < 200 && typeof auth === 'string' && auth.length < 100;
  if (!valid) return res.status(400).json({ error: 'Invalid subscription' });
  try {
    await pool.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [req.userId, endpoint, p256dh, auth]
    );
    // Drops the oldest subscriptions if many devices have piled up
    await pool.query(
      `DELETE FROM push_subscriptions WHERE user_id = $1 AND id NOT IN (
         SELECT id FROM push_subscriptions WHERE user_id = $1 ORDER BY id DESC LIMIT $2)`,
      [req.userId, MAX_SUBSCRIPTIONS_PER_USER]
    );
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

router.delete('/subscribe', authenticateToken, async (req: AuthRequest, res: Response) => {
  const endpoint = req.body?.endpoint;
  if (typeof endpoint !== 'string') return res.status(400).json({ error: 'Invalid request' });
  try {
    await pool.query('DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2', [endpoint, req.userId]);
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

export default router;
