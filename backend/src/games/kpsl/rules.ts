import { clampNumber } from '../../utils/validation';
import { MAX_PLAYERS, SETTING_LIMITS, STARTING_HEARTS, SYMBOLS_BY_MODE, beats, type LobbySettings, type Mode, type Speed } from '../../../../shared/kpsl';

// Rock-paper-scissors: the rules as pure functions, without any room state. The rule table and the setting
// limits are in the shared folder (shared/kpsl.ts), where the user interface reads them too.

export { MAX_PLAYERS, STARTING_HEARTS, type LobbySettings, type Mode, type Speed };

export function symbolsFor(mode: Mode): string[] {
  return SYMBOLS_BY_MODE[mode];
}

export function getRandomSymbol(mode: Mode): string {
  const symbols = symbolsFor(mode);
  return symbols[Math.floor(Math.random() * symbols.length)]!;
}

// A round with many players: the winning hand is the one that no other hand on the table beats. If there are
// several or none (e.g. rock, paper and scissors are all there), the round is a draw.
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

// Who leads once the win target has been reached. A single leader has won the game. Several players can get
// there in the same round, because a round can have many winners: they play a deciding round. Empty = nobody
// has reached the target yet.
export function leadersAtTarget(players: { userId: number }[], wins: Record<number, number>, winsRequired: number): number[] {
  const best = Math.max(0, ...players.map(p => wins[p.userId] || 0));
  if (best < winsRequired) return [];
  return players.filter(p => (wins[p.userId] || 0) === best).map(p => p.userId);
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
