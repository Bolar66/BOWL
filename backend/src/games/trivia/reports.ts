import { pool } from '../../db/pool';
import { logger } from '../../utils/logger';
import { mailAvailable, sendMail } from '../../utils/mailer';
import { REPORT_REASONS, type ReportReason } from '../../../../shared/trivia';
import { QUESTIONS, type TriviaQuestion } from './questions';
import { TEN_QUESTIONS, type TenQuestion } from './ten/questions';

// A player tells that something is wrong with a question. The report is kept with the other feedback, once for each player and
// question, and the maintainer gets the reports of one evening in one e-mail and not in twenty.

const byId = new Map([...Object.values(QUESTIONS).flat(), ...TEN_QUESTIONS].map((q): [string, TriviaQuestion | TenQuestion] => [q.id, q]));
export const isQuestionId = (id: unknown): id is string => typeof id === 'string' && byId.has(id);

const describe = (q: TriviaQuestion | TenQuestion, reason: ReportReason | null) => `${reason ? REPORT_REASONS[reason] : 'Something is wrong'}: “${q.text}” (${q.id})`;

const MAIL_AFTER_MS = 10 * 60 * 1000;
const waiting = new Map<number, { username: string; reports: Map<string, ReportReason | null>; timer: NodeJS.Timeout }>();

export async function reportQuestion({ userId, username, id, reason, userAgent }: {
  userId: number; username: string; id: string; reason: ReportReason | null; userAgent: string;
}): Promise<void> {
  const message = describe(byId.get(id)!, reason);
  // The first tap already counts, and the reason may follow it
  const known = await pool.query(`UPDATE feedback SET message = $3 WHERE user_id = $1 AND category = 'question' AND page = $2`, [userId, id, message]);
  if (!known.rowCount) {
    await pool.query(
      `INSERT INTO feedback (user_id, category, message, page, user_agent) VALUES ($1, 'question', $2, $3, $4)`, [userId, message, id, userAgent]
    );
  }
  if (!process.env.FEEDBACK_EMAIL || !mailAvailable()) return;
  let entry = waiting.get(userId);
  if (!entry) {
    entry = { username, reports: new Map(), timer: setTimeout(() => { void sendReports(userId); }, MAIL_AFTER_MS).unref() };
    waiting.set(userId, entry);
  }
  entry.reports.set(id, reason);
}

export async function sendReports(userId: number): Promise<void> {
  const entry = waiting.get(userId);
  if (!entry) return;
  clearTimeout(entry.timer);
  waiting.delete(userId);
  const lines = [...entry.reports].map(([id, reason]) => {
    const q = byId.get(id)!;
    return `${describe(q, reason)}\n${q.fact ?? ''}\n${q.sources.join('\n')}`;
  });
  const count = lines.length === 1 ? 'a question' : `${lines.length} questions`;
  await sendMail(process.env.FEEDBACK_EMAIL!, `BOWL feedback: ${count} reported (${entry.username})`, `${lines.join('\n\n')}\n\n— ${entry.username}`)
    .catch(err => logger.error({ err }, 'sending the question reports failed'));
}

// The server is stopping: what still waits is sent now, because the next server does not know about it
export async function sendWaitingReports(): Promise<void> {
  await Promise.all([...waiting.keys()].map(sendReports));
}
