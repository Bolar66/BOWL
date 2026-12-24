import { beforeEach, expect, it, vi } from 'vitest';

const { send, rows, removed } = vi.hoisted(() => {
  process.env.VAPID_PUBLIC_KEY = 'public';
  process.env.VAPID_PRIVATE_KEY = 'private';
  return { send: vi.fn(), rows: [] as { id: number; endpoint: string; p256dh: string; auth: string }[], removed: [] as number[] };
});
vi.mock('web-push', () => ({ setVapidDetails: () => {}, sendNotification: send }));
vi.mock('../../src/db/pool', () => ({
  pool: { query: async (sql: string, [id]: [number]) => { if (/^DELETE/.test(sql)) removed.push(id); return { rows }; } },
}));
import { sendPush } from '../../src/utils/push';

const device = (id: number, endpoint = `https://fcm.googleapis.com/fcm/send/${id}`) => ({ id, endpoint, p256dh: 'key', auth: 'auth' });
const invite = { title: 'Game invite', body: 'Aino invites you to play Flag Quiz', url: '/flag-quiz/ABCD', tag: 'invite-1' };

beforeEach(() => { rows.length = 0; removed.length = 0; send.mockReset().mockResolvedValue({}); });

it('goes to every device of the user at once, and is thrown away when it is too old', async () => {
  rows.push(device(1), device(2));
  expect(await sendPush(7, invite, { keepSeconds: 900 })).toBe(2);
  expect(send).toHaveBeenCalledWith({ endpoint: rows[0]!.endpoint, keys: { p256dh: 'key', auth: 'auth' } }, JSON.stringify(invite), expect.objectContaining({ TTL: 900, urgency: 'high' }));
});

it('a device that has turned notifications off is forgotten, but one with a passing problem is not', async () => {
  rows.push(device(1), device(2), device(3), device(4, 'https://attacker.example/steal'));
  send.mockImplementation(async ({ endpoint }: { endpoint: string }) => {
    if (endpoint.endsWith('1')) throw Object.assign(new Error('gone'), { statusCode: 410 });
    if (endpoint.endsWith('2')) throw Object.assign(new Error('busy'), { statusCode: 503 });
  });
  expect(await sendPush(7, invite, { keepSeconds: 900 })).toBe(1);
  expect(removed.sort()).toEqual([1, 4]);
  expect(send).toHaveBeenCalledTimes(3);
});
