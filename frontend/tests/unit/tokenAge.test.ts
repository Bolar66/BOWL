import { describe, expect, it } from 'vitest';
import { shouldRenew } from '../../src/context/tokenAge';

const encode = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const token = (payload: unknown) => `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.allekirjoitus`;
const DAY = 24 * 60 * 60;
const ISSUED = 1_800_000_000;
const after = (seconds: number) => (ISSUED + seconds) * 1000;

describe('shouldRenew', () => {
  it('renews a token that is a day old', () => {
    const t = token({ userId: 1, sid: 5, iat: ISSUED });
    expect(shouldRenew(t, after(DAY - 1))).toBe(false);
    expect(shouldRenew(t, after(DAY))).toBe(true);
  });

  it('renews a token without a login number at once', () => {
    expect(shouldRenew(token({ userId: 1, iat: ISSUED }), after(1))).toBe(true);
  });

  it('leaves a broken token to the server', () => {
    expect(shouldRenew('ei-tunniste')).toBe(false);
    expect(shouldRenew('a.%%%.c')).toBe(false);
    expect(shouldRenew(token({ userId: 1, sid: 5 }))).toBe(false);
    expect(shouldRenew(token({ sid: 5, iat: '1800000000' }))).toBe(false);
  });
});
