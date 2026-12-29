import { pool } from '../db/pool';
import { logger } from '../utils/logger';

// Keeps the rooms over a restart of the server, such as a release (docs/adr/0008-rooms-are-saved-on-shutdown.md).
//
// Rooms live in memory. When the server stops, the rooms that somebody is in are written to the database, and the devices of
// the players connect again by themselves. The next server takes a room from the database when its first player comes back.

export type GameName = 'kpsl' | 'flags' | 'trivia' | 'shuffleboard' | 'knockout' | 'lastCard' | 'fiftyTwo' | 'holdem';

interface Keeper {
  // Change this when a room saved by the previous release would not work any more. Such a room is not brought back.
  version: number;
  // Stops every room that somebody is in and gives its state. After this the game no longer knows the rooms.
  freeze: () => { code: string; state: object }[];
  revive: (state: never) => void;
}

const keepers = new Map<GameName, Keeper>();
export function keepRooms<State extends object>(game: GameName, keeper: Omit<Keeper, 'revive'> & { revive: (state: State) => void }) {
  keepers.set(game, keeper as Keeper);
}

// Nobody comes back after this
const KEPT_MINUTES = 5;

// PostgreSQL does not take a NUL character or half of an emoji, and one of them in one room would stop every room from being saved
const REFUSED = /[\0\p{Surrogate}]/gu;

// JSON has no Map or Set
type Packed = { $map: [unknown, unknown][] } | { $set: unknown[] };
export function pack(state: object): string {
  return JSON.stringify(state, (_key, value: unknown) =>
    (value instanceof Map ? { $map: [...value] } : value instanceof Set ? { $set: [...value] }
      : typeof value === 'string' ? value.replace(REFUSED, '') : value));
}
export function unpack<T>(json: string): T {
  return JSON.parse(json, (_key, value: Partial<Packed> | null) => {
    if (value && typeof value === 'object') {
      if ('$map' in value) return new Map(value.$map);
      if ('$set' in value) return new Set(value.$set);
    }
    return value;
  }) as T;
}

// A room that was brought back after a crash and is in use at the next one is not brought back again: it may be the reason
const survivors = new Set<string>();

export async function saveRooms({ crashed }: { crashed: boolean }): Promise<number> {
  const rows: { game: string; code: string; state: string }[] = [];
  for (const [game, keeper] of keepers) {
    for (const { code, state } of keeper.freeze()) {
      if (crashed && survivors.has(`${game}/${code}`)) continue;
      rows.push({ game, code, state: pack({ version: keeper.version, crashed, room: state }) });
    }
  }
  if (rows.length > 0) {
    await pool.query(
      `INSERT INTO saved_rooms (game, code, state) SELECT * FROM unnest($1::text[], $2::text[], $3::jsonb[])
       ON CONFLICT (game, code) DO UPDATE SET state = EXCLUDED.state, saved_at = now()`,
      [rows.map(r => r.game), rows.map(r => r.code), rows.map(r => r.state)]
    );
  }
  return rows.length;
}

async function bringBack(game: GameName, code: string): Promise<void> {
  // The row is deleted as it is read, so a room comes back only once
  const { rows } = await pool.query<{ state: string }>(
    `DELETE FROM saved_rooms WHERE game = $1 AND code = $2 AND saved_at > now() - make_interval(mins => $3) RETURNING state::text AS state`,
    [game, code, KEPT_MINUTES]
  );
  const keeper = keepers.get(game);
  if (!rows[0] || !keeper) return;
  const { version, crashed, room } = unpack<{ version: number; crashed: boolean; room: never }>(rows[0].state);
  if (version !== keeper.version) return;
  if (crashed) survivors.add(`${game}/${code}`);
  keeper.revive(room);
  logger.info({ game, room: code }, 'room brought back after a restart');
}

let closed = false;
// This server is stopping: the rooms that it saves are for the next one
export function leaveRoomsToNextServer() { closed = true; }

// Several players come back at the same moment: all of them wait for the same query
const coming = new Map<string, Promise<void>>();

// Call when a room is not in memory. After this it is, if the previous server had saved it.
export async function findSavedRoom(game: GameName, code: string): Promise<void> {
  // No answer: the connection closes in a moment, and the device asks the next server
  if (closed) return new Promise(() => {});
  const key = `${game}/${code}`;
  let search = coming.get(key);
  if (!search) {
    search = bringBack(game, code)
      .catch(err => logger.error({ err, game, room: code }, 'bringing a room back failed'))
      .finally(() => coming.delete(key));
    coming.set(key, search);
  }
  await search;
}

export async function purgeSavedRooms(): Promise<void> {
  await pool.query('DELETE FROM saved_rooms WHERE saved_at < now() - make_interval(mins => $1)', [KEPT_MINUTES]);
}
