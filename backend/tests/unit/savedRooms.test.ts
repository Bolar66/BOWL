import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findSavedRoom, keepRooms, leaveRoomsToNextServer, pack, saveRooms, unpack } from '../../src/games/savedRooms';

interface Row { game: string; code: string; state: string }
const table = new Map<string, Row>();
const query = vi.fn(async (sql: string, params: unknown[]) => {
  if (/^INSERT/.test(sql)) {
    const [games, codes, states] = params as string[][];
    games!.forEach((game, i) => table.set(`${game}/${codes![i]}`, { game, code: codes![i]!, state: states![i]! }));
    return { rows: [] };
  }
  const row = table.get(`${params[0]}/${params[1]}`);
  table.delete(`${params[0]}/${params[1]}`);
  return { rows: row ? [row] : [] };
});
vi.mock('../../src/db/pool', () => ({ pool: { query: (sql: string, params: unknown[]) => query(sql, params) } }));

// A game with rooms that only have a name
let open: string[] = [];
const revived: string[] = [];
const keeper = (version: number) => keepRooms('flags', {
  version,
  freeze: () => open.splice(0).map(name => ({ code: name, state: { name, players: new Map([[1, new Set(['a'])]]) } })),
  revive: ({ name, players }: { name: string; players: Map<number, Set<string>> }) => {
    expect(players.get(1)).toEqual(new Set(['a']));
    revived.push(name);
    open.push(name);
  },
});

beforeEach(() => { table.clear(); open = []; revived.length = 0; keeper(1); });

describe('rooms over a restart', () => {
  it('maps and sets survive the trip through JSON, also inside each other', () => {
    const state = { players: new Map([[7, { name: 'Ville', sockets: new Set<string>(), answers: [null, { ok: true }] }]]), empty: new Map(), left: undefined, at: 5 };
    expect(unpack(pack(state))).toEqual(state);
  });

  it('characters that the database refuses are left out, and whole emoji stay', () => {
    const packed = pack({ chat: ['a\0b', 'Hello \ud83c', '\udf55 half', 'pizza \ud83c\udf55'] });
    expect(packed).not.toMatch(/\\u0000|\\ud[89a-f]/i);
    expect(unpack(packed)).toEqual({ chat: ['ab', 'Hello ', ' half', 'pizza \ud83c\udf55'] });
  });

  it('a room comes back once, although several players ask for it at the same moment', async () => {
    open = ['AAAAAA', 'BBBBBB'];
    expect(await saveRooms({ crashed: false })).toBe(2);
    await Promise.all([findSavedRoom('flags', 'AAAAAA'), findSavedRoom('flags', 'AAAAAA')]);
    await findSavedRoom('flags', 'AAAAAA');
    await findSavedRoom('flags', 'CCCCCC');
    expect(revived).toEqual(['AAAAAA']);
    expect([...table.keys()]).toEqual(['flags/BBBBBB']);
  });

  it('nothing is written when nobody is playing', async () => {
    query.mockClear();
    expect(await saveRooms({ crashed: false })).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });

  it('a room of an older version of the game is left behind', async () => {
    open = ['DDDDDD'];
    await saveRooms({ crashed: false });
    keeper(2);
    await findSavedRoom('flags', 'DDDDDD');
    expect(revived).toEqual([]);
  });

  it('a room that was in use at two crashes in a row is not brought back again', async () => {
    open = ['EEEEEE'];
    await saveRooms({ crashed: true });
    await findSavedRoom('flags', 'EEEEEE');
    expect(revived).toEqual(['EEEEEE']);
    expect(await saveRooms({ crashed: true })).toBe(0);
  });

  it('a server that is stopping does not take the rooms back', async () => {
    open = ['FFFFFF'];
    leaveRoomsToNextServer();
    await saveRooms({ crashed: false });
    void findSavedRoom('flags', 'FFFFFF');
    expect([...table.keys()]).toEqual(['flags/FFFFFF']);
  });
});
