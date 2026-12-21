import { describe, expect, it } from 'vitest';
import { errorStatusCode, isUniqueViolation, pgErrorCode } from '../../src/utils/errors';

describe('virheiden tunnistus', () => {
  it('lukee Postgresin virhekoodin vain merkkijonona', () => {
    expect(pgErrorCode({ code: '23505' })).toBe('23505');
    expect(pgErrorCode({ code: 23505 })).toBeUndefined();
    expect(pgErrorCode(new Error('x'))).toBeUndefined();
    expect(pgErrorCode(null)).toBeUndefined();
    expect(pgErrorCode('23505')).toBeUndefined();
  });

  it('tunnistaa yksikäsitteisyysehdon rikkomisen', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
    expect(isUniqueViolation({ code: '23503' })).toBe(false);
    expect(isUniqueViolation(undefined)).toBe(false);
  });

  it('lukee HTTP-tilakoodin vain numerona', () => {
    expect(errorStatusCode({ statusCode: 410 })).toBe(410);
    expect(errorStatusCode({ statusCode: '410' })).toBeUndefined();
    expect(errorStatusCode(42)).toBeUndefined();
  });
});
