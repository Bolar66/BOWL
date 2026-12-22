import { Router, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { resolveImageToken } from '../games/flags/rooms';
import { getRecords, parseLevel } from '../games/flags/records';
import { FRONTEND_DIR } from '../web/paths';

const router = Router();

// Flag images are fetched with a random token, so the image address does not reveal the correct answer. In
// production the images are in the frontend build, in development in the public folder.
const FLAG_DIRS = [
  path.join(FRONTEND_DIR, 'dist/flags'),
  path.join(FRONTEND_DIR, 'public/flags'),
];

router.get('/img/:token', (req, res) => {
  const code = resolveImageToken(req.params.token);
  // eslint-disable-next-line security/detect-unsafe-regex -- a fixed-length expression without nested repeats
  if (!code || !/^[a-z]{2}(-[a-z]{3})?$/.test(code)) return res.status(404).end();
  // The code was checked above (2 letters + optional region), so the path stays inside the flag folder
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  const file = FLAG_DIRS.map(dir => path.join(dir, `${code}.svg`)).find(f => fs.existsSync(f));
  if (!file) return res.status(404).end();
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.type('image/svg+xml').sendFile(file);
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
