import { think } from '../../../../shared/otto';
import type { BotLevel, Shot, Stone, Team } from '../../../../shared/shuffleboard';

// The other rooms get their turn in between, so that nobody has to wait for Otto
const SLICE_MS = 8;
export async function chooseShot(stones: readonly Stone[], team: Team, left: number, level: BotLevel): Promise<Shot> {
  const thinking = think(stones, team, left, level);
  let since = performance.now();
  for (;;) {
    const { done, value } = thinking.next();
    if (done) return value;
    if (performance.now() - since < SLICE_MS) continue;
    await new Promise(resolve => setImmediate(resolve));
    since = performance.now();
  }
}
