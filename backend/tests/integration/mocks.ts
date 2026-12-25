import { vi } from 'vitest';

// Database stand-ins for the integration tests: the game logic really runs, but nothing is written to a
// database. Tests can check what would have been saved.

// Rooms that "were created" through the REST API (a KPSL room is created with POST /api/games)
export const lobbyGames = new Map<string, { id: number; status: string; hostUserId: number }>();

export const gameQueriesMock = {
  getGameIdByRoomCode: vi.fn(async (roomCode: string) => lobbyGames.get(roomCode)?.id ?? null),
  getLatestGameByRoomCode: vi.fn(async (roomCode: string) => lobbyGames.get(roomCode) ?? null),
  markGameStarted: vi.fn(async (_gameId: number, _players: number[], _mode: string, _wins: number) => {}),
  saveRound: vi.fn(async () => {}),
  finalizeGame: vi.fn(async (_gameId: number, ..._result: unknown[]) => {}),
  createGameRow: vi.fn(async (_mode: string, _wins: number, _host: number, _players: number[], _inUse?: (roomCode: string) => boolean) => ({ id: 999, roomCode: 'NEXT' })),
};

// Versions of login tokens (auth/tokens.ts checks them on every request). A missing user = version 0, so that
// the tokens in the tests are valid; deleted = null.
export const tokenVersions = new Map<number, number | null>();
// The logins (the table sessions): number → who it belongs to and when it started
export const sessions = new Map<number, { userId: number; startedAt: Date }>();
let nextSession = 1;

// Default handling: an empty result, and an id for inserts. A test can replace this (mockImplementation).
export interface QueryResult { rows: any[]; rowCount: number }

export async function defaultQuery(sql: string, params: unknown[] = []): Promise<QueryResult> {
  if (/SELECT token_version FROM users/i.test(sql)) {
    const version = tokenVersions.has(params[0] as number) ? tokenVersions.get(params[0] as number) : 0;
    return version === null ? { rows: [], rowCount: 0 } : { rows: [{ token_version: version }], rowCount: 1 };
  }
  if (/SET token_version = token_version \+ 1/i.test(sql)) {
    const id = params[0] as number;
    const next = (tokenVersions.get(id) ?? 0) + 1;
    tokenVersions.set(id, next);
    return { rows: [{ token_version: next }], rowCount: 1 };
  }
  if (/INSERT INTO sessions/i.test(sql)) {
    const id = nextSession++;
    sessions.set(id, { userId: params[0] as number, startedAt: new Date() });
    return { rows: [{ id }], rowCount: 1 };
  }
  if (/FROM sessions WHERE (id|user_id) = /i.test(sql)) {
    const session = sessions.get(params[0] as number);
    if (/^\s*DELETE/i.test(sql)) {
      if (/WHERE id = /i.test(sql)) sessions.delete(params[0] as number);
      else for (const [id, s] of sessions) if (s.userId === params[0]) sessions.delete(id);
      return { rows: [], rowCount: 0 };
    }
    return session ? { rows: [{ user_id: session.userId, started_at: session.startedAt }], rowCount: 1 } : { rows: [], rowCount: 0 };
  }
  if (/^\s*INSERT/i.test(sql) && /RETURNING id/i.test(sql)) return { rows: [{ id: 1, token_version: 0 }], rowCount: 1 };
  return { rows: [], rowCount: 0 };
}

// Direct queries (the flag quiz and the routes)
export const poolMock = {
  query: vi.fn(defaultQuery),
  on: vi.fn(),
  end: vi.fn(async () => {}),
};

// The anonymous usage totals counted so far, in order. Each call must carry the metric name and nothing else.
export function countedUsage(): string[] {
  return poolMock.query.mock.calls
    .filter(([sql]) => /INSERT INTO usage_daily/i.test(sql))
    .map(([, params]) => {
      if (params?.length !== 1) throw new Error(`usage_daily got extra data: ${JSON.stringify(params)}`);
      return params[0] as string;
    });
}

// Keeps the questions drawn for the flag quiz, so that the test knows the correct answers (the question sent
// to players does not reveal the country)
export const generatedQuestions: import('../../src/games/flags/quiz').Question[][] = [];
