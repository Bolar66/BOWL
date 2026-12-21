// Kivi-paperi-sakset: säännöt ja asetusten rajat, joita sekä palvelin että käyttöliittymä käyttävät.
// Palvelin ratkaisee kierrokset näillä säännöillä, ja käyttöliittymä näyttää samat säännöt pelaajalle,
// joten ne eivät voi erota toisistaan. Tässä kansiossa ei ole riippuvuuksia eikä ajonaikaista tilaa.

export type Mode = 'classic' | 'extended';
export type Speed = 'fast' | 'relaxed';

export const SYMBOLS_BY_MODE: Record<Mode, string[]> = {
  classic: ['rock', 'paper', 'scissors'],
  extended: ['rock', 'paper', 'scissors', 'lizard', 'spock'],
};

// Kuka voittaa kenet ja millä verbillä. "object" on hävinnyt käsi lauseen objektina (oikea sijamuoto).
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

// Hostin valitsemat asetukset ennen pelin alkua — näytetään myös muille pelaajille
export interface LobbySettings {
  mode: Mode;
  winsRequired: number;
  speed: Speed;
  firstRoundSeconds: number;
  laterRoundSeconds: number;
  roundGap: number;
}

// Numeroasetusten rajat ja oletusarvot. Palvelin rajaa saamansa arvot näihin, ja aulan valitsimet
// käyttävät samoja rajoja.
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
