// The day of the Daily Bowl changes at midnight in Finland

const ZONE = 'Europe/Helsinki';
const DAY_MS = 24 * 60 * 60 * 1000;
const parts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

const read = (at: number) => Object.fromEntries(parts.formatToParts(at).map(p => [p.type, p.value])) as Record<string, string>;

export function dayOf(at: number): string {
  const { year, month, day } = read(at);
  return `${year}-${month}-${day}`;
}

export const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);

// Until the next midnight. On the two days when the clocks are moved it is an hour off in the small hours, and the page only
// asks again.
export function untilNextDay(at: number): number {
  const { hour, minute, second } = read(at);
  return DAY_MS - ((Number(hour) * 60 + Number(minute)) * 60 + Number(second)) * 1000 - (at % 1000);
}

// How many days in a row, counted back from today. Today does not have to be done yet.
export function streakOf(done: ReadonlySet<string>, today: string): number {
  let day = done.has(today) ? today : dayBefore(today);
  let count = 0;
  for (; done.has(day); day = dayBefore(day)) count += 1;
  return count;
}
