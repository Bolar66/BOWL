import { Router, Response } from 'express';
import { answerDaily, getDaily } from '../games/daily/daily';
import { authenticateToken, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authenticateToken);

const PROBLEMS = {
  over: [409, 'This Daily Bowl is over. There is a new one.'],
  order: [409, 'Answer the tasks in order.'],
  invalid: [400, 'Invalid answer'],
} as const;

// The tasks of today, the player's own answers so far, and the friends when all of them are given
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    res.json(await getDaily(req.userId!));
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

router.post('/answer', async (req: AuthRequest, res: Response) => {
  const { day, task, value } = req.body ?? {};
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isInteger(task) || task < 0) return res.status(400).json({ error: 'Invalid request' });
  try {
    const outcome = await answerDaily(req.userId!, day, task, value);
    if ('answer' in outcome) return res.json(outcome.answer);
    const [status, error] = PROBLEMS[outcome.problem];
    res.status(status).json({ error });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

export default router;
