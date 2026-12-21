import { vi } from 'vitest';

// Tietokannan korvikkeet integraatiotesteille: pelilogiikka ajetaan oikeasti, mutta mitään ei
// kirjoiteta tietokantaan. Testit voivat tarkistaa, mitä olisi tallennettu.

// Huoneet, jotka "on luotu" REST-rajapinnan kautta (KPSL-huone syntyy POST /api/games -kutsulla)
export const lobbyGames = new Map<string, { id: number; status: string; hostUserId: number }>();

export const gameQueriesMock = {
  getGameIdByRoomCode: vi.fn(async (roomCode: string) => lobbyGames.get(roomCode)?.id ?? null),
  getLatestGameByRoomCode: vi.fn(async (roomCode: string) => lobbyGames.get(roomCode) ?? null),
  markGameStarted: vi.fn(async (_gameId: number, _players: number[], _mode: string, _wins: number) => {}),
  saveRound: vi.fn(async () => {}),
  finalizeGame: vi.fn(async () => {}),
  createGameRow: vi.fn(async () => 999),
  getUserAvatar: vi.fn(async () => ({ avatarEmoji: null, avatarColor: null, avatarImage: null })),
};

// Kirjautumistunnisteiden versiot (auth/tokens.ts tarkistaa ne jokaisella pyynnöllä).
// Puuttuva käyttäjä = versio 0, jotta testien tunnisteet kelpaavat; poistettu = null.
export const tokenVersions = new Map<number, number | null>();

// Oletuskäsittely: tyhjä tulos, lisäyksille tunniste. Testi voi korvata tämän (mockImplementation).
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
  if (/^\s*INSERT/i.test(sql) && /RETURNING id/i.test(sql)) return { rows: [{ id: 1, token_version: 0 }], rowCount: 1 };
  return { rows: [], rowCount: 0 };
}

// Suorat kyselyt (lippuvisa ja reitit)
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

// Lippuvisan arvotut kysymykset talteen, jotta testi tietää oikeat vastaukset
// (pelaajille lähtevä kysymys ei paljasta maata)
export const generatedQuestions: import('../../src/games/flags/quiz').Question[][] = [];
