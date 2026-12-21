// Rock-paper-scissors: the rules and setting limits used by both the server and the user interface. The
// server decides the rounds with these rules and the user interface shows the same rules to the player, so
// they cannot drift apart. This folder has no dependencies and no run-time state.

export type Mode = 'classic' | 'extended';
export type Speed = 'fast' | 'relaxed';

export const SYMBOLS_BY_MODE: Record<Mode, string[]> = {
  classic: ['rock', 'paper', 'scissors'],
  extended: ['rock', 'paper', 'scissors', 'lizard', 'spock'],
};

// Who beats whom, and with which verb. "object" is the losing hand as the object of the Finnish sentence (in
// the right case).
export interface Rule { from: string; to: string; verb: string; object: string; modes: Mode[] }

export const RULES: Rule[] = [
  { from: 'rock', to: 'scissors', verb: 'murskaa', object: 'sakset', modes: ['classic', 'extended'] },
  { from: 'paper', to: 'rock', verb: 'peittää', object: 'kiven', modes: ['classic', 'extended'] },
  { from: 'scissors', to: 'paper', verb: 'leikkaavat', object: 'paperin', modes: ['classic', 'extended'] },
  { from: 'rock', to: 'lizard', verb: 'murskaa', object: 'liskon', modes: ['extended'] },
  { from: 'paper', to: 'spock', verb: 'kumoaa', object: 'Spockin', modes: ['extended'] },
  { from: 'scissors', to: 'lizard', verb: 'katkaisevat', object: 'liskon', modes: ['extended'] },
  { from: 'lizard', to: 'spock', verb: 'myrkyttää', object: 'Spockin', modes: ['extended'] },
  { from: 'lizard', to: 'paper', verb: 'syö', object: 'paperin', modes: ['extended'] },
  { from: 'spock', to: 'scissors', verb: 'hajottaa', object: 'sakset', modes: ['extended'] },
  { from: 'spock', to: 'rock', verb: 'höyrystää', object: 'kiven', modes: ['extended'] },
];

export function rulesForMode(mode: Mode): Rule[] {
  return RULES.filter(r => r.modes.includes(mode));
}

export function beats(mode: Mode, winner: string, loser: string): boolean {
  return RULES.some(r => r.from === winner && r.to === loser && r.modes.includes(mode));
}

export const MAX_PLAYERS = 4;
export const STARTING_HEARTS = 3;

// The settings chosen by the host before the game starts; the other players see them too
export interface LobbySettings {
  mode: Mode;
  winsRequired: number;
  speed: Speed;
  firstRoundSeconds: number;
  laterRoundSeconds: number;
  roundGap: number;
}

// Limits and defaults of the number settings. The server limits the values it gets to these, and the controls
// in the lobby use the same limits.
export const SETTING_LIMITS = {
  winsRequired: { min: 1, max: 10, default: 3 },
  firstRoundSeconds: { min: 5, max: 20, default: 15 },
  laterRoundSeconds: { min: 3, max: 15, default: 8 },
  roundGap: { min: 2, max: 10, default: 5 },
} as const;

export const DEFAULT_LOBBY_SETTINGS: LobbySettings = {
  mode: 'classic',
  winsRequired: SETTING_LIMITS.winsRequired.default,
  speed: 'fast',
  firstRoundSeconds: SETTING_LIMITS.firstRoundSeconds.default,
  laterRoundSeconds: SETTING_LIMITS.laterRoundSeconds.default,
  roundGap: SETTING_LIMITS.roundGap.default,
};
