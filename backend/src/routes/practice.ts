import { Router, Response } from 'express';
import { isHand, styleOf } from '../../../shared/mind';
import { latestMoves, playPractice, startPractice } from '../games/kpsl/practice';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';

const router = Router();
const startLimit = rateLimit({ name: 'practice', windowMs: 10 * 60 * 1000, max: 40, perUser: true, message: 'That was a lot of practice. Wait a moment.' });

router.use(authenticateToken);

// Start a practice game against the bowl
router.post('/', startLimit, async (req: AuthRequest, res: Response) => {
  try {
    res.status(201).json(await startPractice(req.userId!));
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// Play a hand. The hand of the bowl was locked before this, and its seal has been told already.
router.post('/hand', async (req: AuthRequest, res: Response) => {
  const { game, round, hand } = req.body ?? {};
  if (typeof game !== 'string' || !Number.isInteger(round) || !isHand(hand)) return res.status(400).json({ error: 'Invalid request' });
  try {
    const reply = await playPractice(req.userId!, game, round, hand);
    if (!reply) return res.status(409).json({ error: 'This practice game is over. Start a new one.' });
    res.json(reply);
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// How the player plays, for the own profile only: a friend would win with it
router.get('/style', async (req: AuthRequest, res: Response) => {
  try {
    res.json(styleOf(await latestMoves(req.userId!)));
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

export default router;
