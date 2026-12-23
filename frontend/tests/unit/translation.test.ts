// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('asks browsers not to translate the app, because a translated page stops working in the middle of a game', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  expect(html).toContain('<html lang="en" translate="no">');
  expect(html).toContain('<meta name="google" content="notranslate" />');
});
