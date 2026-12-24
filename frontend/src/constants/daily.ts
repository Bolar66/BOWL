import type { Credit } from '../../../shared/daily';

export const DAILY_NAME = 'Daily Bowl';

// Remembers on this device that today is done, so that the front page can tell it without asking the server. Somebody else may
// log in on the same device.
const KEY = 'daily';
interface Done { day: string; userId: number; credits: Credit[] }

export function rememberDaily(userId: number, day: string, credits: Credit[]) {
  try { localStorage.setItem(KEY, JSON.stringify({ day, userId, credits } satisfies Done)); } catch { /* the front page only shows less */ }
}

// The same day as on the server: it changes at midnight in Finland
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Helsinki', year: 'numeric', month: '2-digit', day: '2-digit' });
export const today = (now = new Date()) => day.format(now);

export function dailyDone(userId: number | undefined): Credit[] | null {
  try {
    const done = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Done | null;
    return done?.day === today() && done.userId === userId && Array.isArray(done.credits) ? done.credits : null;
  } catch { return null; }
}

// "3 h 12 min", or "12 min" in the last hour
export function untilText(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

export const VERDICT = ['Not this time', 'Almost', 'Right'] as const;

const WORDS = ['Not your day. It happens.', 'One to be proud of', 'Two of the five', 'More right than wrong', 'Almost a perfect bowl', 'A perfect bowl!'] as const;
export const resultWords = (right: number) => WORDS[right]!;
