import type { OnTable } from './deck';
import { atEdge, type Places } from './places';

// The others hold their cards up, so the backs are seen. Card i of n in a fan. open: turned for everybody to see.
export function fan(places: Places, angle: number, i: number, n: number, open: boolean): OnTable {
  const { table, tall, small } = places;
  const at = atEdge(table, angle, open ? -0.42 : Math.abs(angle) > 80 ? -0.34 : -0.16);
  const side = Math.atan2(table.x - at.x, 1.4 - at.z);
  const yaw = side * (open ? 0.35 : 0.62);
  const spread = Math.min(0.17, (tall ? 0.9 : 0.95) / Math.max(1, n - 1));
  const a = (i - (n - 1) / 2) * spread;
  // The cards turn around a point below them, where the hand is
  const far = small * (open ? 2.3 : 1.55);
  const [dx, dy] = [Math.sin(a) * far, Math.cos(a) * far - far];
  const tilt = open ? -0.72 : -0.3;
  const lift = small * 0.72 + (open ? 0.05 : 0) + dy * Math.cos(tilt);
  const deep = (i - n) * small * 0.042 + dy * Math.sin(tilt);
  return {
    x: at.x + dx * Math.cos(yaw) + deep * Math.sin(yaw),
    y: Math.max(small * 0.3, lift),
    z: at.z - dx * Math.sin(yaw) + deep * Math.cos(yaw),
    yaw, tilt, roll: -a,
  };
}

// Cards land at random, but the same card is always in the same place. From -0.5 to 0.5.
export const chance = (card: number, salt: number) => { const v = Math.sin(card * 12.9898 + salt * 78.233) * 43758.5453; return v - Math.floor(v) - 0.5; };
