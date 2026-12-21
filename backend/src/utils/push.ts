import * as webpush from 'web-push';
import { pool } from '../db/pool';
import { isAllowedPushEndpoint } from './pushEndpoint';
import { errorStatusCode } from './errors';
import { logger } from '../utils/logger';

// Push notifications (Web Push). Keys from environment variables: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
// VAPID_SUBJECT (e.g. mailto:address@example.com). Without the keys no notifications are sent (the rest of
// the app works as usual).
const publicKey = process.env.VAPID_PUBLIC_KEY;
const privateKey = process.env.VAPID_PRIVATE_KEY;
export const pushEnabled = !!(publicKey && privateKey);

if (pushEnabled) {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', publicKey!, privateKey!);
}

export function getPublicKey() {
  return publicKey ?? null;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export async function sendPush(userId: number, payload: PushPayload): Promise<void> {
  if (!pushEnabled) return;
  const subs = await pool.query('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1', [userId]);
  await Promise.all(subs.rows.map(async (s) => {
    // To be safe, checked when sending too: an odd address stored before the limit existed is deleted
    if (!isAllowedPushEndpoint(s.endpoint)) {
      await pool.query('DELETE FROM push_subscriptions WHERE id = $1', [s.id]);
      return;
    }
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { TTL: 60 * 60 }
      );
    } catch (err) {
      // An expired or cancelled subscription is deleted
      const status = errorStatusCode(err);
      if (status === 404 || status === 410) {
        await pool.query('DELETE FROM push_subscriptions WHERE id = $1', [s.id]);
      } else {
        logger.error({ err, status }, 'sending the push notification failed');
      }
    }
  }));
}
