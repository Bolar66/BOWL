import { createHash } from 'crypto';
import { z } from 'zod';
import { pool } from '../db/pool';
import { TokenBucket } from '../realtime/tokenBucket';
import { countTrouble } from './alerts';
import { FAULT_KINDS, type FaultReport } from '../../../shared/faults';

// Faults in the browsers of the players. Without these a fault is noticed only if somebody tells about it.
//
// A report must not contain anything about the player. The browser sends only a few fields, and everything in them that
// could be a name, a room code or something typed is removed here, because the sender cannot be trusted to do it.

export const faultSchema = z.object({
  kind: z.enum(FAULT_KINDS),
  message: z.string().max(2_000),
  stack: z.string().max(10_000),
  page: z.string().max(500),
  version: z.string().max(40),
}) satisfies z.ZodType<FaultReport>;

export interface Fault { kind: string; message: string; places: string; page: string; device: string; version: string }

// The text of an error may quote a value, such as a piece of a message. Addresses and longer numbers go as well.
function cleanMessage(message: string): string {
  return message
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .replace(/\b[a-z]+:\/\/\S+/gi, '<address>')
    .replace(/(["'`\u201c\u2018]).*?(["'`\u201d\u2019]|$)/g, '<value>')
    .replace(/\S+@\S+/g, '<address>')
    .replace(/\d{3,}/g, '<number>')
    .trim()
    .slice(0, 200) || 'No message';
}

// Only the file names of the app and the positions in them, not the names of functions or the addresses
function placesOf(stack: string): string {
  const places: string[] = [];
  for (const part of stack.split(/[\s()@]+/)) {
    const [address, line, column] = [part.split(':').slice(0, -2).join(':'), ...part.split(':').slice(-2)];
    const file = address.split('?')[0]!.split('/').pop()!;
    if (/^[\w.-]{1,80}$/.test(file) && /\.(js|mjs|ts|tsx)$/.test(file) && /^\d{1,7}$/.test(line ?? '') && /^\d{1,7}$/.test(column ?? '')) places.push(`${file}:${line}:${column}`);
    if (places.length === 4) break;
  }
  return places.join(' ');
}

// /room/ABCD → /room/*: the parts of the addresses of the app are lower-case words, everything else is a code or a number
function pageOf(page: string): string {
  const path = page.split(/[?#]/)[0]!;
  return path.split('/').map(part => (/^[a-z-]*$/.test(part) ? part : '*')).join('/').slice(0, 100) || '/';
}

// A rough kind of the device, not its version or model
function deviceOf(userAgent: string): string {
  const system = /iPhone|iPad/.test(userAgent) ? 'iOS' : /Android/.test(userAgent) ? 'Android'
    : /Windows/.test(userAgent) ? 'Windows' : /Mac OS X/.test(userAgent) ? 'Mac' : /Linux/.test(userAgent) ? 'Linux' : 'other';
  const browser = /Edg/.test(userAgent) ? 'Edge' : /Firefox|FxiOS/.test(userAgent) ? 'Firefox'
    : /Chrome|CriOS/.test(userAgent) ? 'Chrome' : /Safari/.test(userAgent) ? 'Safari' : 'other';
  return `${system} ${browser}`;
}

const TEXTS = { behind: 'The show was over 2 seconds behind the others', silent: 'A dead connection was made again' };

export function cleanFault(report: FaultReport, userAgent: string): Fault {
  const known = report.kind === 'error' ? null : TEXTS[report.kind];
  return {
    kind: report.kind,
    message: known ?? cleanMessage(report.message),
    places: known ? '' : placesOf(report.stack),
    page: pageOf(report.page),
    device: deviceOf(userAgent),
    version: /^[a-z0-9]{1,12}$/.test(report.version) ? report.version : 'unknown',
  };
}

// The same fault is one row with a counter, however many times it happens. New kinds are taken only up to a limit, and all
// reports together only at a steady rate, so that a flood of made-up faults cannot fill the database.
const MAX_ROWS = 300;
const budget = new TokenBucket(60, 0.5);

export async function saveFault(fault: Fault): Promise<void> {
  if (!budget.take()) return;
  const { kind, message, places, page, device, version } = fault;
  // The release is not part of the fingerprint, but the file names change with it when the code changes
  const fingerprint = createHash('sha256').update([kind, message, places, page, device].join('\n')).digest('hex');
  const saved = await pool.query<{ is_new: boolean }>(
    `INSERT INTO client_faults (fingerprint, kind, message, places, page, device, version)
     SELECT $1::varchar, $2, $3, $4, $5, $6, $7
      WHERE (SELECT COUNT(*) FROM client_faults) < $8 OR EXISTS (SELECT 1 FROM client_faults WHERE fingerprint = $1::varchar)
     ON CONFLICT (fingerprint) DO UPDATE SET count = client_faults.count + 1, last_seen = now(), version = EXCLUDED.version
     RETURNING count = 1 AS is_new`,
    [fingerprint, kind, message, places, page, device, version, MAX_ROWS]
  );
  if (kind === 'error' && saved.rows[0]?.is_new) countTrouble('browser_error');
}

export const FAULT_DAYS = 30;

export async function purgeOldFaults(): Promise<void> {
  await pool.query('DELETE FROM client_faults WHERE last_seen < now() - make_interval(days => $1)', [FAULT_DAYS]);
}
