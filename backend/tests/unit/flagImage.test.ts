import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { withoutCountry } from '../../src/games/flags/image';

const DIR = path.join(__dirname, '../../../frontend/public/flags');
const FLAGS = fs.readdirSync(DIR).filter(f => f.endsWith('.svg'))
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the flags of the repository
  .map(f => ({ code: f.slice(0, -4), svg: fs.readFileSync(path.join(DIR, f), 'utf8') }));

describe('the picture of a flag question', () => {
  it('takes the country out of the names and keeps the drawing', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" id="flag-icons-ke" viewBox="0 0 640 480"><path id="ke-a" d="M0 0ke-3"/><use xlink:href="#ke-a"/><g clip-path="url(#ke-a)"/></svg>';
    expect(withoutCountry(svg, 'ke')).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><path id="part-a" d="M0 0ke-3"/><use xlink:href="#part-a"/><g clip-path="url(#part-a)"/></svg>');
  });

  it('no flag names its country, and every part is still found', () => {
    expect(FLAGS.length).toBeGreaterThan(200);
    for (const { code, svg } of FLAGS) {
      const sent = withoutCountry(svg, code);
      expect(sent, code).not.toContain('flag-icons');
      for (const before of ['"', '#', '.', ' ']) expect(sent, code).not.toContain(`${before}${code}-`);
      const names = new Set([...sent.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
      for (const [, used] of sent.matchAll(/(?:href="|url\()#([^")]+)/g)) expect(names, `${code} ${used}`).toContain(used);
    }
  });
});
