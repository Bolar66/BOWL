import { Router, Response } from 'express';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { getRecords } from '../games/trivia/records';
import { TRIVIA_COUNTS } from '../../../shared/trivia';

const router = Router();

// Solo records: the best results of the user and their friends for a length of the game
router.get('/records', authenticateToken, async (req: AuthRequest, res: Response) => {
  const count = Number(req.query.count);
  if (!TRIVIA_COUNTS.includes(count)) return res.status(400).json({ error: 'Invalid request' });
  try {
    res.json({ records: await getRecords(req.userId!, count) });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

export default router;
