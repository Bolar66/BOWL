import { Router, Response } from 'express';
import { pool } from '../db/pool';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { mailAvailable, sendMail } from '../utils/mailer';
import { logger } from '../utils/logger';

const router = Router();
const CATEGORIES = new Set(['bug', 'idea', 'other']);
const CATEGORY_LABEL: Record<string, string> = { bug: 'Bug', idea: 'Idea', other: 'Other' };
const MAX_MESSAGE = 1000;

router.use(rateLimit({ name: 'feedback', windowMs: 10 * 60 * 1000, max: 8, message: 'Thanks for the feedback! Wait a moment before sending more.' }));

// Feedback is stored in the database and sent to the maintainer by e-mail if FEEDBACK_EMAIL is set
router.post('/', authenticateToken, async (req: AuthRequest, res: Response) => {
  const { category, message, page } = req.body ?? {};
  if (typeof category !== 'string' || !CATEGORIES.has(category)) return res.status(400).json({ error: 'Choose the type of feedback' });
  if (typeof message !== 'string' || !message.trim()) return res.status(400).json({ error: 'Write your feedback' });
  const text = message.trim().slice(0, MAX_MESSAGE);
  const pagePath = typeof page === 'string' ? page.slice(0, 200) : null;
  const userAgent = (req.get('user-agent') ?? '').slice(0, 300);

  try {
    await pool.query(
      'INSERT INTO feedback (user_id, category, message, page, user_agent) VALUES ($1, $2, $3, $4, $5)',
      [req.userId, category, text, pagePath, userAgent]
    );
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, 'server error');
    return res.status(500).json({ error: 'Saving the feedback failed' });
  }

  const to = process.env.FEEDBACK_EMAIL;
  if (to && mailAvailable()) {
    sendMail(
      to,
      `BOWL feedback: ${CATEGORY_LABEL[category]} (${req.username})`,
      `${text}\n\n— ${req.username}\nPage: ${pagePath ?? '-'}\nDevice: ${userAgent}`
    ).catch(err => logger.error({ err }, 'sending the feedback e-mail failed'));
  }
});

export default router;
