import { describe, expect, it } from 'vitest';
import { tokenIssuedAt } from '../../src/context/tokenAge';

const encode = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const token = (payload: unknown) => `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.allekirjoitus`;

describe('tokenIssuedAt', () => {
  it('reads the time of issue in milliseconds', () => {
    expect(tokenIssuedAt(token({ userId: 1, iat: 1_800_000_000 }))).toBe(1_800_000_000_000);
  });

  it('returns null for a token that is broken or has no iat field', () => {
    expect(tokenIssuedAt('ei-tunniste')).toBeNull();
    expect(tokenIssuedAt('a.%%%.c')).toBeNull();
    expect(tokenIssuedAt(token({ userId: 1 }))).toBeNull();
    expect(tokenIssuedAt(token({ iat: '1800000000' }))).toBeNull();
  });
});
