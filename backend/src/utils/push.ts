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

// A push service that does not answer must not keep the request waiting
const TIMEOUT_MS = 4_000;

// Tells how many devices of the user it was sent to. Urgent: a phone that sleeps shows it at once, and not with the next
// batch. After the given time an unseen notification is thrown away, e.g. an invite to a game that is already over.
export async function sendPush(userId: number, payload: PushPayload, { keepSeconds }: { keepSeconds: number }): Promise<number> {
  if (!pushEnabled) return 0;
  const subs = await pool.query('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1', [userId]);
  const sent = await Promise.all(subs.rows.map(async (s): Promise<boolean> => {
    // To be safe, checked when sending too: an odd address stored before the limit existed is deleted
    if (!isAllowedPushEndpoint(s.endpoint)) {
      await pool.query('DELETE FROM push_subscriptions WHERE id = $1', [s.id]);
      return false;
    }
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { TTL: keepSeconds, urgency: 'high', timeout: TIMEOUT_MS }
      );
      return true;
    } catch (err) {
      // An expired or cancelled subscription is deleted
      const status = errorStatusCode(err);
      if (status === 404 || status === 410) {
        await pool.query('DELETE FROM push_subscriptions WHERE id = $1', [s.id]);
      } else {
        logger.error({ err, status }, 'sending the push notification failed');
      }
      return false;
    }
  }));
  return sent.filter(Boolean).length;
}
