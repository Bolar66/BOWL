import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearMailLimits, MAIL_PAUSE_MS, MAILS_PER_DAY, MAILS_PER_DAY_FROM_ONE_PLACE, MAILS_PER_DAY_IN_ALL, refuseAccountMail } from '../../src/auth/mailLimit';
import { securityEvent } from '../../src/security/events';

vi.mock('../../src/security/events', () => ({ securityEvent: vi.fn() }));

const nextMinute = () => vi.advanceTimersByTime(MAIL_PAUSE_MS);
const from = (ip: string) => ({ ip, get: () => undefined }) as unknown as Request;
// Everybody has an address and a place of their own unless the test says otherwise
const ask = (userId: number, { kind = 'reset' as 'reset' | 'verify', to = `${userId}@example.com`, ip = `10.0.${userId >> 8}.${userId & 255}` } = {}) =>
  refuseAccountMail({ kind, userId, to, req: from(ip) }) === null;
const loggedLimit = () => vi.mocked(securityEvent).mock.calls.map(([event, info]) => [event, info?.details?.limit]);

beforeEach(() => { vi.useFakeTimers(); clearMailLimits(); vi.mocked(securityEvent).mockClear(); });
afterEach(() => { vi.useRealTimers(); });

describe('messages to an account', () => {
  it('one a minute, whatever comes at the same time', () => {
    expect(Array.from({ length: 8 }, () => ask(1)).filter(Boolean)).toHaveLength(1);
    // Another kind of message and another account have their own limits
    expect(ask(1, { kind: 'verify' })).toBe(true);
    expect(ask(2)).toBe(true);
    nextMinute();
    expect(ask(1)).toBe(true);
  });

  it('a mistyped address can be corrected at once, but not many times', () => {
    const tries = Array.from({ length: MAILS_PER_DAY + 1 }, (_, i) => refuseAccountMail({ kind: 'verify', userId: 1, to: `try${i}@example.com`, req: from('10.0.0.1') }));
    expect(tries).toEqual([...Array<null>(MAILS_PER_DAY).fill(null), 'full']);
    expect(loggedLimit()).toEqual([['rate_limited', 'account-mail']]);
    expect(refuseAccountMail({ kind: 'verify', userId: 1, to: 'try0@example.com', req: from('10.0.0.1') })).toBe('wait');
  });

  it('only a few a day, and the limit is in the security log', () => {
    for (let i = 0; i < MAILS_PER_DAY; i++) { expect(ask(1)).toBe(true); nextMinute(); }
    expect(ask(1)).toBe(false);
    expect(ask(1)).toBe(false);
    expect(loggedLimit()).toEqual([['rate_limited', 'address-mail']]);
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    expect(ask(1)).toBe(true);
  });

  it('new accounts do not help to fill the inbox of somebody else', () => {
    const to = (userId: number) => ask(userId, { kind: 'verify', to: userId % 2 ? 'victim@example.com' : 'Victim@Example.com' });
    expect([to(1), to(2)]).toEqual([true, false]);
    for (let userId = 3; userId < 3 + MAILS_PER_DAY - 1; userId++) { nextMinute(); expect(to(userId)).toBe(true); }
    nextMinute();
    expect(to(100)).toBe(false);
    expect(loggedLimit()).toEqual([['rate_limited', 'address-mail']]);
    // A link for a forgotten password still goes to the same address
    expect(ask(200, { to: 'victim@example.com' })).toBe(true);
  });

  it('one place cannot use up the messages of everybody, not even with many addresses of the same network', () => {
    for (let userId = 1; userId <= MAILS_PER_DAY_FROM_ONE_PLACE; userId++) expect(ask(userId, { ip: `2001:db8:1:1::${userId}` })).toBe(true);
    expect(ask(500, { ip: '2001:db8:1:1::ffff' })).toBe(false);
    expect(loggedLimit()).toEqual([['rate_limited', 'place-mail']]);
    expect(ask(501, { ip: '2001:db8:ffff::1' })).toBe(true);
  });

  it('all accounts together leave messages for the alerts', () => {
    for (let userId = 1; userId <= MAILS_PER_DAY_IN_ALL; userId++) expect(ask(userId, { kind: 'verify' })).toBe(true);
    expect(ask(9_999, { kind: 'verify' })).toBe(false);
    expect(loggedLimit()).toEqual([['rate_limited', 'all-mail']]);
  });
});
