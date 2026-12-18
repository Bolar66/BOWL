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

// Suorat kyselyt (lippuvisa ja reitit): tyhjä tulos, lisäyksille tunniste
export const poolMock = {
  query: vi.fn(async (sql: string) => {
    if (/^\s*INSERT/i.test(sql) && /RETURNING id/i.test(sql)) return { rows: [{ id: 1 }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  }),
  on: vi.fn(),
  end: vi.fn(async () => {}),
};

// Lippuvisan arvotut kysymykset talteen, jotta testi tietää oikeat vastaukset
// (pelaajille lähtevä kysymys ei paljasta maata)
export const generatedQuestions: import('../../src/games/flags/quiz').Question[][] = [];
