import type { UsageMetric } from './counters';

export interface UsageRow { day: string; metric: string; count: number }
export interface FaultRow { kind: string; message: string; places: string; page: string; device: string; version: string; count: number; last_seen: string }

const GAMES: { title: string; kinds: { label: string; started: UsageMetric; finished: UsageMetric }[] }[] = [
  {
    title: 'Rock-paper-scissors',
    kinds: [
      { label: 'with friends', started: 'kpsl_started_friends', finished: 'kpsl_finished_friends' },
      { label: 'against bots', started: 'kpsl_started_bots', finished: 'kpsl_finished_bots' },
      { label: 'practice', started: 'kpsl_started_practice', finished: 'kpsl_finished_practice' },
    ],
  },
  {
    title: 'Knockout cup',
    kinds: [
      { label: 'with friends', started: 'knockout_started_friends', finished: 'knockout_finished_friends' },
      { label: 'against bots', started: 'knockout_started_bots', finished: 'knockout_finished_bots' },
    ],
  },
  {
    title: 'Flag quiz',
    kinds: [
      { label: 'with friends', started: 'flags_started_friends', finished: 'flags_finished_friends' },
      { label: 'solo', started: 'flags_started_solo', finished: 'flags_finished_solo' },
      { label: 'practice', started: 'flags_started_practice', finished: 'flags_finished_practice' },
    ],
  },
  {
    title: 'Trivia quiz',
    kinds: [
      { label: 'with friends', started: 'trivia_started_friends', finished: 'trivia_finished_friends' },
      { label: 'solo', started: 'trivia_started_solo', finished: 'trivia_finished_solo' },
    ],
  },
  {
    title: 'Shuffleboard',
    kinds: [
      { label: 'with friends', started: 'shuffleboard_started_friends', finished: 'shuffleboard_finished_friends' },
      { label: 'against the bot', started: 'shuffleboard_started_solo', finished: 'shuffleboard_finished_solo' },
    ],
  },
  {
    title: 'Last Card',
    kinds: [
      { label: 'with friends', started: 'lastcard_started_friends', finished: 'lastcard_finished_friends' },
      { label: 'against bots', started: 'lastcard_started_bots', finished: 'lastcard_finished_bots' },
    ],
  },
  {
    title: '52',
    kinds: [
      { label: 'with friends', started: 'fiftytwo_started_friends', finished: 'fiftytwo_finished_friends' },
      { label: 'against bots', started: 'fiftytwo_started_bots', finished: 'fiftytwo_finished_bots' },
    ],
  },
  {
    title: "Texas hold'em",
    kinds: [
      { label: 'with friends', started: 'holdem_started_friends', finished: 'holdem_finished_friends' },
      { label: 'against bots', started: 'holdem_started_bots', finished: 'holdem_finished_bots' },
    ],
  },
  { title: 'Daily Bowl', kinds: [{ label: 'the five of the day', started: 'daily_started_solo', finished: 'daily_finished_solo' }] },
];

const percent = (part: number, whole: number) => (whole === 0 ? '-' : `${Math.round((part / whole) * 100)} %`);

function line(label: string, ...cells: (string | number)[]) {
  return label.padEnd(24) + cells.map(c => String(c).padStart(11)).join('');
}

// Turns the stored totals into the text that `npm run stats` prints
export function formatUsageReport(rows: UsageRow[], days: number): string {
  const total = (metric: UsageMetric) => rows.filter(r => r.metric === metric).reduce((sum, r) => sum + r.count, 0);
  const out = [`BOWL usage, last ${days} days`, '', line('', 'started', 'finished', 'completed')];

  for (const game of GAMES) {
    out.push(game.title);
    for (const kind of game.kinds) {
      const started = total(kind.started);
      const finished = total(kind.finished);
      out.push(line(`  ${kind.label}`, started, finished, percent(finished, started)));
    }
  }
  out.push('', `New accounts: ${total('account_guest')} guests, ${total('account_registered')} registered`);

  const perDay = new Map<string, number>();
  for (const r of rows) if (r.metric.includes('_started_')) perDay.set(r.day, (perDay.get(r.day) ?? 0) + r.count);
  if (perDay.size > 0) {
    out.push('', 'Games started per day');
    for (const [day, count] of [...perDay].sort(([a], [b]) => a.localeCompare(b))) {
      out.push(`  ${day}  ${String(count).padStart(4)}  ${'#'.repeat(Math.min(count, 50))}`);
    }
  }
  return out.join('\n');
}

// Faults in the browsers of the players, the most common first (monitoring/clientFaults.ts)
export function formatFaults(rows: FaultRow[]): string {
  if (rows.length === 0) return 'Faults in browsers: none';
  return ['Faults in browsers', ...rows.flatMap(r => [
    `  ${String(r.count).padStart(4)}x  ${r.message}`,
    `         ${[r.page, r.device, `release ${r.version}`, `last ${r.last_seen}`, r.places].filter(Boolean).join(', ')}`,
  ])].join('\n');
}

// `npm run stats -- 7` shows a week; anything that is not a sensible number of days falls back to 30
export function parseDays(arg: string | undefined): number {
  const days = Number(arg);
  return Number.isInteger(days) && days >= 1 && days <= 366 ? days : 30;
}
