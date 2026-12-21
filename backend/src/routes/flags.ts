import { Router, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { resolveImageToken } from '../games/flags/rooms';
import { getRecords, parseLevel } from '../games/flags/records';
import { FRONTEND_DIR } from '../web/paths';

const router = Router();

// Lippukuvat haetaan satunnaisella tunnisteella, jottei kuvan osoite paljasta oikeaa vastausta.
// Tuotannossa kuvat ovat frontendin buildissa, kehityksessä public-kansiossa.
const FLAG_DIRS = [
  path.join(FRONTEND_DIR, 'dist/flags'),
  path.join(FRONTEND_DIR, 'public/flags'),
];

router.get('/img/:token', (req, res) => {
  const code = resolveImageToken(req.params.token);
  // eslint-disable-next-line security/detect-unsafe-regex -- kiinteän pituinen lauseke, ei sisäkkäisiä toistoja
  if (!code || !/^[a-z]{2}(-[a-z]{3})?$/.test(code)) return res.status(404).end();
  // Koodi on tarkistettu yllä (2 kirjainta + valinnainen alue), joten polku pysyy lippukansiossa
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  const file = FLAG_DIRS.map(dir => path.join(dir, `${code}.svg`)).find(f => fs.existsSync(f));
  if (!file) return res.status(404).end();
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.type('image/svg+xml').sendFile(file);
});

// Yksinpelin ennätykset: oma ja kavereiden paras tulos tasolle ja pituudelle
router.get('/records', authenticateToken, async (req: AuthRequest, res: Response) => {
  const level = parseLevel(req.query.level);
  const count = Number(req.query.count);
  if (!level || ![10, 15, 20].includes(count)) return res.status(400).json({ error: 'Virheellinen pyyntö' });
  try {
    res.json({ records: await getRecords(req.userId!, level, count) });
  } catch (err) {
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ error: 'Palvelinvirhe' });
  }
});

export default router;
