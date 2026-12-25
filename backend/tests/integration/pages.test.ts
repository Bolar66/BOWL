import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { contentSecurityPolicy } from '../../../shared/csp';
import { startServer } from './helpers';

/* eslint-disable security/detect-non-literal-fs-filename -- a folder that this test makes for itself */
// Without an address of its own for the frontend, the backend serves the build of the frontend itself
delete process.env.FRONTEND_URL;
const folder = mkdtempSync(path.join(tmpdir(), 'bowl-pages-'));
mkdirSync(path.join(folder, 'dist', 'assets'), { recursive: true });
writeFileSync(path.join(folder, 'dist', 'index.html'), '<!doctype html><title>BOWL</title><meta property="og:image" content="__ORIGIN__/og.png">');
writeFileSync(path.join(folder, 'dist', 'assets', 'app.js'), 'export {}');

vi.mock('../../src/web/paths', () => ({ REPO_ROOT: folder, FRONTEND_DIR: folder }));
vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));

let url: string;
let close: () => Promise<void>;
beforeAll(async () => { ({ url, close } = await startServer()); });
afterAll(async () => { await close(); rmSync(folder, { recursive: true, force: true }); });

describe('the pages from the backend', () => {
  it('have the same security policy as the pages of the static site', async () => {
    for (const page of ['/', '/games', '/index.html', '/assets/app.js']) {
      const res = await fetch(url + page);
      expect([res.status, res.headers.get('content-security-policy')], page).toEqual([200, contentSecurityPolicy(undefined)]);
    }
    expect(await (await fetch(`${url}/games`)).text()).toContain(`${url}/og.png`);
  });

  it('do not loosen the policy of the API', async () => {
    expect((await fetch(`${url}/api/nothing-here`)).headers.get('content-security-policy')).toContain("default-src 'none'");
  });
});
