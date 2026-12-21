import { clampNumber } from '../../utils/validation';
import { MAX_PLAYERS, SETTING_LIMITS, STARTING_HEARTS, SYMBOLS_BY_MODE, beats, type LobbySettings, type Mode, type Speed } from '../../../../shared/kpsl';

// Kivi-paperi-sakset: pelin säännöt puhtaina funktioina, ilman huoneen tilaa. Sääntötaulukko ja
// asetusten rajat ovat jaetussa kansiossa (shared/kpsl.ts), josta myös käyttöliittymä ne lukee.

export { MAX_PLAYERS, STARTING_HEARTS, type LobbySettings, type Mode, type Speed };

export function symbolsFor(mode: Mode): string[] {
  return SYMBOLS_BY_MODE[mode];
}

export function getRandomSymbol(mode: Mode): string {
  const symbols = symbolsFor(mode);
  return symbols[Math.floor(Math.random() * symbols.length)]!;
}

// Monen pelaajan kierros: voittaja on se käsi, jota mikään muu esillä oleva käsi ei voita.
// Jos sellaisia on useampi tai ei yhtään (esim. kivi, paperi ja sakset kaikki), kierros on tasapeli.
export function determineWinners(
  results: { userId: number; symbol: string | null }[],
  mode: Mode
): { winnerUserIds: number[]; isDraw: boolean } {
  const validResults = results.filter(r => r.symbol !== null);
  if (validResults.length === 0) return { winnerUserIds: [], isDraw: true };

  const symbolsPresent = Array.from(new Set(validResults.map(r => r.symbol as string)));
  if (symbolsPresent.length <= 1) {
    return { winnerUserIds: validResults.map(r => r.userId), isDraw: validResults.length > 1 };
  }

  const survivors = symbolsPresent.filter(s => !symbolsPresent.some(t => t !== s && beats(mode, t, s)));
  if (survivors.length === 1) {
    const winningSymbol = survivors[0];
    return { winnerUserIds: validResults.filter(r => r.symbol === winningSymbol).map(r => r.userId), isDraw: false };
  }
  return { winnerUserIds: validResults.map(r => r.userId), isDraw: true };
}

const clampSetting = (value: unknown, { min, max, default: fallback }: { min: number; max: number; default: number }) =>
  clampNumber(value, min, max, fallback);

export function clampWinsRequired(value: unknown): number {
  return clampSetting(value, SETTING_LIMITS.winsRequired);
}

export function sanitizeSettings(input: unknown): LobbySettings {
  const s = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  return {
    mode: s.mode === 'extended' ? 'extended' : 'classic',
    winsRequired: clampWinsRequired(s.winsRequired),
    speed: s.speed === 'relaxed' ? 'relaxed' : 'fast',
    firstRoundSeconds: clampSetting(s.firstRoundSeconds, SETTING_LIMITS.firstRoundSeconds),
    laterRoundSeconds: clampSetting(s.laterRoundSeconds, SETTING_LIMITS.laterRoundSeconds),
    roundGap: clampSetting(s.roundGap, SETTING_LIMITS.roundGap),
  };
}
