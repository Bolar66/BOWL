import type { FaultKind, FaultReport } from '../../../shared/faults';
import { AuthError } from '../api/request';
import { API_URL } from '../config';

// The commit that the page was built from (vite.config.ts)
declare const __APP_VERSION__: string;

// Tells the server about faults in this browser, so that they are noticed even when nobody reports them. Nothing about the
// player is sent; the server also removes everything that could be a name, a code or something typed.

// The same fault is told once, and only a few in all: a fault that repeats itself must not become a flood
const MAX_REPORTS = 5;
const told = new Set<string>();

// Not faults of this app: a browser's own notice, scripts of other sites, and a connection that is down
const NOISE = /ResizeObserver loop|^Script error|Failed to fetch|Load failed|NetworkError|AbortError|The play\(\) request was interrupted/i;
const EXTENSION = /-extension:\/\//;

function send(report: Omit<FaultReport, 'page' | 'version'>) {
  const key = `${report.kind}\n${report.message}`;
  if (told.has(key) || told.size >= MAX_REPORTS) return;
  told.add(key);
  const body: FaultReport = { ...report, message: report.message.slice(0, 2_000), stack: report.stack.slice(0, 10_000), page: window.location.pathname, version: __APP_VERSION__ };
  // keepalive: the report is sent even if the page is closed
  fetch(`${API_URL}/faults`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true })
    .catch(() => { /* nobody to tell */ });
}

export function reportError(error: unknown) {
  const { name, message, stack } = error instanceof Error ? error : { name: '', message: typeof error === 'string' ? error : 'Not an error', stack: '' };
  if (NOISE.test(message) || NOISE.test(name) || EXTENSION.test(stack ?? '') || error instanceof AuthError) return;
  send({ kind: 'error', message: name && name !== 'Error' ? `${name}: ${message}` : message, stack: stack ?? '' });
}

export function reportFault(kind: Exclude<FaultKind, 'error'>) {
  send({ kind, message: '', stack: '' });
}

export function watchFaults() {
  window.addEventListener('error', e => { if (e.error) reportError(e.error); });
  window.addEventListener('unhandledrejection', e => reportError(e.reason));
}

// Tests start each case from nothing
export function forgetTold() {
  told.clear();
}
