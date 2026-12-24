import { Pool } from 'pg';

// Loaded into the server of the load test before the server itself. The games live in memory and use the database only when a
// player arrives and when a game ends, so the test leaves it out: it measures the server and not the network to the database,
// and thousands of test players are not written anywhere.

let nextId = 1;
const answer = (sql: string) => {
  if (/SELECT NOW\(\)/i.test(sql)) return { rows: [{ now: new Date() }], rowCount: 1 };
  if (/SELECT token_version FROM users/i.test(sql)) return { rows: [{ token_version: 0 }], rowCount: 1 };
  if (/^\s*INSERT/i.test(sql) && /RETURNING id/i.test(sql)) return { rows: [{ id: nextId++, token_version: 0 }], rowCount: 1 };
  return { rows: [], rowCount: 0 };
};
Object.assign(Pool.prototype, {
  query: async (sql: string | { text: string }) => answer(typeof sql === 'string' ? sql : sql.text),
  connect: async () => ({ query: async (sql: string) => answer(sql), release() {} }),
  end: async () => {},
});

// How long the server has worked and how long it has waited for something to do. The processor time that Windows gives is not
// used: it misses work that comes in pieces of less than 16 ms.
export interface Vitals { busyMs: number; idleMs: number; memoryMb: number }
setInterval(() => {
  const { active, idle } = performance.eventLoopUtilization();
  process.send?.({ busyMs: active, idleMs: idle, memoryMb: process.memoryUsage().rss / 1e6 } satisfies Vitals);
}, 500).unref();
