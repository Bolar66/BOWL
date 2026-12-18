import { clampNumber } from '../../utils/validation';

// Kivi-paperi-sakset (ja Lisko–Spock): pelin säännöt puhtaina funktioina, ilman huoneen tilaa.

export type Mode = 'classic' | 'extended';
export type Speed = 'fast' | 'relaxed';

export const SYMBOLS_CLASSIC = ['rock', 'paper', 'scissors'];
export const SYMBOLS_EXTENDED = ['rock', 'paper', 'scissors', 'lizard', 'spock'];

const BEATS_CLASSIC: Record<string, string[]> = { rock: ['scissors'], paper: ['rock'], scissors: ['paper'] };
const BEATS_EXTENDED: Record<string, string[]> = {
  rock: ['scissors', 'lizard'], paper: ['rock', 'spock'], scissors: ['paper', 'lizard'],
  lizard: ['spock', 'paper'], spock: ['scissors', 'rock'],
};

export const MAX_PLAYERS = 4;
export const STARTING_HEARTS = 3;

export function symbolsFor(mode: Mode): string[] {
  return mode === 'extended' ? SYMBOLS_EXTENDED : SYMBOLS_CLASSIC;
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
  const beats = mode === 'extended' ? BEATS_EXTENDED : BEATS_CLASSIC;
  const validResults = results.filter(r => r.symbol !== null);
  if (validResults.length === 0) return { winnerUserIds: [], isDraw: true };

  const symbolsPresent = Array.from(new Set(validResults.map(r => r.symbol as string)));
  if (symbolsPresent.length <= 1) {
    return { winnerUserIds: validResults.map(r => r.userId), isDraw: validResults.length > 1 };
  }

  const survivors = symbolsPresent.filter(s => !symbolsPresent.some(t => t !== s && beats[t]?.includes(s)));
  if (survivors.length === 1) {
    const winningSymbol = survivors[0];
    return { winnerUserIds: validResults.filter(r => r.symbol === winningSymbol).map(r => r.userId), isDraw: false };
  }
  return { winnerUserIds: validResults.map(r => r.userId), isDraw: true };
}

// Hostin valitsemat asetukset ennen pelin alkua — näytetään myös muille pelaajille
export interface LobbySettings {
  mode: Mode;
  winsRequired: number;
  speed: Speed;
  firstRoundSeconds: number;
  laterRoundSeconds: number;
  roundGap: number;
}

export function clampWinsRequired(value: unknown): number {
  return clampNumber(value, 1, 10, 3);
}

export function sanitizeSettings(input: unknown): LobbySettings {
  const s = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  return {
    mode: s.mode === 'extended' ? 'extended' : 'classic',
    winsRequired: clampWinsRequired(s.winsRequired),
    speed: s.speed === 'relaxed' ? 'relaxed' : 'fast',
    firstRoundSeconds: clampNumber(s.firstRoundSeconds, 5, 20, 15),
    laterRoundSeconds: clampNumber(s.laterRoundSeconds, 3, 15, 8),
    roundGap: clampNumber(s.roundGap, 2, 10, 5),
  };
}
