import { describe, expect, it } from 'vitest';
import { errorStatusCode, isUniqueViolation, pgErrorCode } from '../../src/utils/errors';

describe('recognising errors', () => {
  it('reads the Postgres error code only as a string', () => {
    expect(pgErrorCode({ code: '23505' })).toBe('23505');
    expect(pgErrorCode({ code: 23505 })).toBeUndefined();
    expect(pgErrorCode(new Error('x'))).toBeUndefined();
    expect(pgErrorCode(null)).toBeUndefined();
    expect(pgErrorCode('23505')).toBeUndefined();
  });

  it('recognises a violated unique constraint', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
    expect(isUniqueViolation({ code: '23503' })).toBe(false);
    expect(isUniqueViolation(undefined)).toBe(false);
  });

  it('reads the HTTP status code only as a number', () => {
    expect(errorStatusCode({ statusCode: 410 })).toBe(410);
    expect(errorStatusCode({ statusCode: '410' })).toBeUndefined();
    expect(errorStatusCode(42)).toBeUndefined();
  });
});
