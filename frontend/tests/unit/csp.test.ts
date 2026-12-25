// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy } from '../../../shared/csp';

const API = 'https://kpsl-peli.onrender.com';

describe('Content-Security-Policy', () => {
  const csp = contentSecurityPolicy(API);
  const directive = (name: string) => csp.split('; ').find(d => d.startsWith(`${name} `));

  it('runs only the site\'s own scripts and styles', () => {
    expect(directive('script-src')).toBe("script-src 'self'");
    expect(directive('style-src')).toBe("style-src 'self'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
  });

  it('connects only to the site itself and the API', () => {
    expect(directive('connect-src')).toBe(`connect-src 'self' ${API} wss://kpsl-peli.onrender.com`);
  });

  it('blocks plugins, framing and foreign form targets', () => {
    expect(directive('object-src')).toBe("object-src 'none'");
    expect(directive('frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(directive('form-action')).toBe("form-action 'self'");
  });

  it('matches the header served in production (render.yaml)', () => {
    const yaml = readFileSync(new URL('../../../render.yaml', import.meta.url), 'utf8');
    const served = /name: Content-Security-Policy\s+value: "([^"]+)"/.exec(yaml)?.[1];
    expect(served).toBe(csp);
  });
});
