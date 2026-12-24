import { Router, Response } from 'express';
import { pool } from '../db/pool';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { mailAvailable, sendMail } from '../utils/mailer';
import { logger } from '../utils/logger';
import { isQuestionId, reportQuestion } from '../games/trivia/reports';
import { REPORT_REASONS, type ReportReason } from '../../../shared/trivia';

const router = Router();
const CATEGORIES = new Set(['bug', 'idea', 'other']);
const CATEGORY_LABEL: Record<string, string> = { bug: 'Bug', idea: 'Idea', other: 'Other' };
const MAX_MESSAGE = 1000;

const limit = (name: string, max: number) => rateLimit({ name, windowMs: 10 * 60 * 1000, max, message: 'Thanks for the feedback! Wait a moment before sending more.' });

// Feedback is stored in the database and sent to the maintainer by e-mail if FEEDBACK_EMAIL is set
router.post('/', limit('feedback', 8), authenticateToken, async (req: AuthRequest, res: Response) => {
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

// Something is wrong with a question of the trivia show. The browser tells only which question it was.
router.post('/question', limit('question-report', 60), authenticateToken, async (req: AuthRequest, res: Response) => {
  const { question, reason = null } = req.body ?? {};
  if (!isQuestionId(question) || (reason !== null && !(typeof reason === 'string' && Object.keys(REPORT_REASONS).includes(reason)))) {
    return res.status(400).json({ error: 'Invalid request' });
  }
  try {
    await reportQuestion({
      userId: req.userId!, username: req.username!, id: question, reason: reason as ReportReason | null, userAgent: (req.get('user-agent') ?? '').slice(0, 300),
    });
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ error: 'Saving the feedback failed' });
  }
});

export default router;
