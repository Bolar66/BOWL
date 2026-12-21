import fs from 'fs';
import path from 'path';

// Repon juurikansio (jossa ovat backend/ ja frontend/). Haetaan ylöspäin tämän tiedoston sijainnista,
// koska syvyys vaihtelee: kehityksessä backend/src/web, käännettynä backend/dist/backend/src/web.
function findRepoRoot(start: string): string {
  let dir = start;
  for (;;) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- kansiot haetaan tämän tiedoston sijainnista, ei käyttäjän syötteestä
    if (fs.existsSync(path.join(dir, 'frontend')) && fs.existsSync(path.join(dir, 'backend'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return path.resolve(start, '../../..');
    dir = parent;
  }
}

export const REPO_ROOT = findRepoRoot(__dirname);
export const FRONTEND_DIR = path.join(REPO_ROOT, 'frontend');
