import fs from 'fs';
import path from 'path';

// The root folder of the repo (which contains backend/ and frontend/). Searched upwards from this file,
// because the depth varies: backend/src/web in development, backend/dist/backend/src/web when compiled.
function findRepoRoot(start: string): string {
  let dir = start;
  for (;;) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the folders are found from the location of this file, not from user input
    if (fs.existsSync(path.join(dir, 'frontend')) && fs.existsSync(path.join(dir, 'backend'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return path.resolve(start, '../../..');
    dir = parent;
  }
}

export const REPO_ROOT = findRepoRoot(__dirname);
export const FRONTEND_DIR = path.join(REPO_ROOT, 'frontend');
