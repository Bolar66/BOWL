import { Router, Response } from 'express';
import path from 'path';
import fs from 'fs/promises';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { withoutCountry } from '../games/flags/image';
import { resolveImageToken } from '../games/flags/rooms';
import { getRecords, parseLevel } from '../games/flags/records';
import { FRONTEND_DIR } from '../web/paths';

const router = Router();

// In production the images are in the frontend build, in development in the public folder
const FLAG_DIRS = [
  path.join(FRONTEND_DIR, 'dist/flags'),
  path.join(FRONTEND_DIR, 'public/flags'),
];

async function readFlag(code: string): Promise<string | null> {
  for (const dir of FLAG_DIRS) {
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the code is checked below
      return await fs.readFile(path.join(dir, `${code}.svg`), 'utf8');
    } catch { /* it may be in the next folder */ }
  }
  return null;
}

// Flag images are fetched with a random token, so the image address does not reveal the correct answer, and neither does
// the image
router.get('/img/:token', async (req, res) => {
  const code = resolveImageToken(req.params.token);
  // eslint-disable-next-line security/detect-unsafe-regex -- a fixed-length expression without nested repeats
  if (!code || !/^[a-z]{2}(-[a-z]{3})?$/.test(code)) return res.status(404).end();
  // The code was checked above (2 letters + optional region), so the path stays inside the flag folder
  const svg = await readFlag(code);
  if (!svg) return res.status(404).end();
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.type('image/svg+xml').send(withoutCountry(svg, code));
});

// Solo records: the best result of the user and their friends for a level and length
router.get('/records', authenticateToken, async (req: AuthRequest, res: Response) => {
  const level = parseLevel(req.query.level);
  const count = Number(req.query.count);
  if (!level || ![10, 15, 20].includes(count)) return res.status(400).json({ error: 'Invalid request' });
  try {
    res.json({ records: await getRecords(req.userId!, level, count) });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

export default router;
