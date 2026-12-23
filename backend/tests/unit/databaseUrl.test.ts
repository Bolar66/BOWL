import { parse } from 'pg-connection-string';
import { describe, expect, it, vi } from 'vitest';
import { strictTls } from '../../src/db/url';

const url = (query: string) => `postgres://user:p%40ss@db.example/bowl${query}`;

describe('the connection to the database', () => {
  it.each(['prefer', 'require', 'verify-ca', 'verify-full'])('always checks the certificate (sslmode=%s)', mode => {
    const warned = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    for (const query of [`?sslmode=${mode}`, `?sslmode=${mode}&channel_binding=require`, `?channel_binding=require&sslmode=${mode}`]) {
      const strict = strictTls(url(query))!;
      expect(strict).toBe(url(query.replace(`sslmode=${mode}`, 'sslmode=verify-full')));
      // An empty object means the defaults of Node: an unknown certificate or a wrong name is refused
      expect(parse(strict).ssl).toEqual({});
    }
    expect(warned).not.toHaveBeenCalled();
    warned.mockRestore();
  });

  it.each(['', '?sslmode=disable', '?application_name=sslmode=require'])('leaves other addresses as they are (%s)', query => {
    expect(strictTls(url(query))).toBe(url(query));
  });

  it('a missing address stays missing', () => {
    expect(strictTls(undefined)).toBeUndefined();
  });
});
