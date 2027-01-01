import { describe, expect, it } from 'vitest';
import { CHOICES, COLORS, DEFAULT_LOOK, isLook, LOOK_LENGTH, readLook, SIZES, writeLook, type Look } from '../../../shared/puppet';

const FIRST = '55504110020000202a30ai10';

describe('the code of a puppet', () => {
  // A choice that moves in its list would change the puppets that players have saved
  it('means the same as when the first puppets were saved', () => {
    expect(writeLook(DEFAULT_LOOK)).toBe(FIRST);
    expect(readLook('0a87f7bb7gbff7f9fiiiiiib')).toMatchObject({
      height: -5, width: 5, headSize: 3, head: 'bendy', eyes: 'one', brows: 'joined', nose: 'whiskers', mouth: 'frown', beard: 'long', hair: 'mohawk',
      glasses: 'patch', hat: 'flowers', shirt: 'suit', trousers: 'tutu', skin: '#C9C6CE',
    });
  });

  it('keeps every choice, colour and size', () => {
    const looks: Look[] = [
      ...Object.entries(CHOICES).flatMap(([part, all]) => all.map(choice => ({ ...DEFAULT_LOOK, [part]: choice }))),
      ...Object.entries(COLORS).flatMap(([dye, all]) => all.map(color => ({ ...DEFAULT_LOOK, [dye]: color }))),
      ...SIZES.flatMap(size => Array.from({ length: 11 }, (_, i) => ({ ...DEFAULT_LOOK, [size]: i - 5 }))),
    ];
    for (const look of looks) {
      const code = writeLook(look);
      expect(isLook(code), code).toBe(true);
      expect(readLook(code)).toEqual(look);
    }
    expect(new Set(looks.map(writeLook)).size).toBeGreaterThan(200);
  });

  it('is refused when it is not a puppet that the editor can make', () => {
    const wrong = [null, 5, {}, [FIRST], '', FIRST.slice(1), `${FIRST}0`, `b${FIRST.slice(1)}`, `${FIRST.slice(0, 3)}8${FIRST.slice(4)}`, FIRST.toUpperCase(), `${FIRST.slice(1)}\n`, `-${FIRST.slice(1)}`];
    for (const code of wrong) expect(isLook(code), JSON.stringify(code)).toBe(false);
    expect(FIRST).toHaveLength(LOOK_LENGTH);
  });

  // An open tab may be older than the puppet of another player
  it('a part that the app does not know yet gets the look of the first puppet', () => {
    expect(readLook(`555z${FIRST.slice(4)}zz`)).toEqual(DEFAULT_LOOK);
    expect(readLook(FIRST.slice(0, 5))).toEqual(DEFAULT_LOOK);
  });
});
