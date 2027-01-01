import type * as THREE from 'three';
import type { Look } from '../../../shared/puppet';
import { SHEET } from './cloth';
import { mix } from './sewing';

// The pattern of the knitted parts: a picture with one point for each stitch. The shirt, a sleeve, the hat and the socks
// have their own places on it.
export const SHIRT = { x: 0, y: 0, w: 72, h: 46 };
export const SLEEVE = { x: 72, y: 0, w: 18, h: 32 };
export const SOCK = { x: 92, y: 0, w: 16, h: 12 };
export const HAT = { x: 0, y: 47, w: 72, h: 19 };
export const BRIM = { x: 0, y: 67.2, w: 72, h: 3.6 };

const CREAM = '#F6F2E4';

// The pictures on the shirts are drawn from the top, and the stitches are counted from the bottom
const BOWLS = [
  '............',
  '#..#..#..#..',
  'oooooooooooo',
  '............',
  '...oo.oo.o..',
  '..ooo.oooo..',
  '.##########.',
  '.##########.',
  '..########..',
  '...######...',
  '....####....',
  '............',
  'oooooooooooo',
  '#..#..#..#..',
].reverse();
const HEART = [
  '..##...##..',
  '.####.####.',
  '###########',
  '###########',
  '###########',
  '.#########.',
  '..#######..',
  '...#####...',
  '....###....',
  '.....#.....',
].reverse();
const STAR = [
  '......#......',
  '.....###.....',
  '.....###.....',
  '#############',
  '.###########.',
  '...#######...',
  '...#######...',
  '..####.####..',
  '..##.....##..',
  '.##.......##.',
].reverse();
const SEVEN = [
  '########',
  '########',
  '......##',
  '.....##.',
  '....##..',
  '....##..',
  '...##...',
  '...##...',
  '...##...',
].reverse();
const FLAKE = [
  '.....#......',
  '..#..#..#...',
  '...#.#.#....',
  '.#..###..#..',
  '..#######...',
  '.#..###..#..',
  '...#.#.#....',
  '..#..#..#...',
  '.....#......',
].reverse();
const RAINBOW = ['#7A4BB0', '#2E63B8', '#2E9B6A', '#F2C13A', '#F0873A', '#D8432F'];

// The edges of these shirts have the second colour
const EDGED: readonly Look['shirt'][] = ['bowls', 'heart', 'star', 'snow', 'halves'];
// These have the first colour at the collar and at the wrists
const PLAIN: readonly Look['shirt'][] = ['stripes', 'plain', 'checks', 'dungarees', 'dots', 'zigzag', 'diamonds', 'hoodie', 'football'];

export function edgesOf({ shirt, shirtColor, shirtColor2 }: Look): { collar: string; cuff: string } {
  if (shirt === 'rainbow') return { collar: '#D8432F', cuff: '#2E63B8' };
  const color = shirt === 'suit' ? CREAM : PLAIN.includes(shirt) ? shirtColor : shirtColor2;
  return { collar: color, cuff: color };
}

function diamonds(x: number, y: number, a: string, b: string) {
  const across = Math.abs((x % 18) - 8.5) / 9;
  const next = Math.abs(((x + 9) % 18) - 8.5) / 9;
  const up = Math.abs(((y + 2) % 16) - 7.5) / 8;
  const nextUp = Math.abs(((y + 10) % 16) - 7.5) / 8;
  const thread = Math.abs(across - nextUp) < 0.07 && across + up > 0.25 && next + nextUp > 0.25;
  if (thread) return CREAM;
  return across + up < 0.94 ? b : a;
}

// What goes around the body and the sleeves alike
function around({ shirt, shirtColor: a, shirtColor2: b }: Look, x: number, y: number): string {
  switch (shirt) {
    case 'stripes': return Math.floor(y / 4) % 2 ? b : a;
    case 'checks': { const dark = (Math.floor(x / 4) % 2) + (Math.floor(y / 4) % 2); return dark === 2 ? b : dark ? mix(a, b, 0.5) : a; }
    case 'dots': return Math.hypot(((x + (Math.floor(y / 6) % 2) * 4.5) % 9) - 4, (y % 6) - 2.5) < 1.75 ? b : a;
    case 'zigzag': return Math.floor((y + Math.abs((x % 12) - 6)) / 4) % 2 ? b : a;
    case 'diamonds': return diamonds(x, y, a, b);
    case 'rainbow': return RAINBOW[Math.floor(y / 3.4) % 6]!;
    case 'football': return Math.floor(x / 6) % 2 ? b : a;
    default: return a;
  }
}

function bodyStitch(look: Look, x: number, y: number): string {
  const { shirt, shirtColor: a, shirtColor2: b } = look;
  // How far from the middle of the front
  const side = Math.abs(x - SHIRT.w / 2 + 0.5);
  if (EDGED.includes(shirt) && (y < 4 || y > 43)) return b;
  switch (shirt) {
    case 'halves': return x < SHIRT.w / 2 ? a : b;
    case 'bowls': { const mark = BOWLS[y - 21]?.[x % 12]; return mark === '#' ? b : mark === 'o' ? CREAM : a; }
    case 'heart': return HEART[y - 21]?.[x - 31] === '#' ? b : a;
    case 'star': return STAR[y - 21]?.[x - 30] === '#' ? b : a;
    case 'snow': {
      const line = (y === 16 || y === 32) && x % 2;
      const falling = y > 33 && y % 2 && (x + (y % 4 < 2 ? 0 : 3)) % 6 === 0;
      return FLAKE[y - 20]?.[x % 12] === '#' || line || falling ? CREAM : a;
    }
    case 'football': return side < 7 && y > 17 && y < 33 ? (SEVEN[y - 21]?.[x - 32] === '#' ? b : CREAM) : around(look, x, y);
    case 'dungarees': return y < 21 || (side < 10 && y < 35) || Math.abs(side - 8) < 2.2 ? b : a;
    case 'suit': {
      const open = (y - 17) * 0.34;
      if (y > 17 && side < open) return CREAM;
      return (y > 14 && side < open + 2.6) || side < 0.6 ? mix(a, '#0d0a12', 0.35) : a;
    }
    default: return around(look, x, y);
  }
}

function sleeveStitch(look: Look, x: number, y: number): string {
  const { shirt, shirtColor, shirtColor2 } = look;
  if (shirt === 'suit' && y > 30) return CREAM;
  if (shirt === 'football') return y > 24 && y < 29 ? shirtColor2 : shirtColor;
  if (EDGED.includes(shirt) && y > 29) return shirtColor2;
  if (shirt === 'bowls' && y > 23 && y < 27) return shirtColor2;
  if (shirt === 'snow' && (y === 22 || y === 26) && x % 2) return CREAM;
  return around(look, x, y);
}

export function knit(look: Look) {
  const canvas = document.createElement('canvas');
  canvas.width = SHEET.w;
  canvas.height = SHEET.h;
  const g = canvas.getContext('2d')!;
  const fill = (left: number, low: number, w: number, h: number, stitch: (x: number, y: number) => string) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      g.fillStyle = stitch(x, y);
      g.fillRect(left + x, SHEET.h - 1 - low - y, 1, 1);
    }
  };
  fill(0, 0, SHIRT.w, SHIRT.h, (x, y) => bodyStitch(look, x, y));
  fill(SLEEVE.x, 0, SLEEVE.w, 34, (x, y) => sleeveStitch(look, x, y));
  const stripe = mix(look.hatColor, '#ffffff', 0.42);
  fill(0, HAT.y, HAT.w, 24, (_x, y) => (y > 19 || (y > 8 && y < 11) ? stripe : look.hatColor));
  fill(SOCK.x, 0, SOCK.w, 14, (_x, y) => (y % 4 < 2 ? CREAM : look.shirtColor2));
  return canvas;
}

// Puts the picture of a shape on its place of the pattern
export function onSheet(shape: THREE.BufferGeometry, { x, y, w, h }: typeof SHIRT, turned = false) {
  const uv = shape.attributes.uv!;
  for (let i = 0; i < uv.count; i++) {
    const [across, up] = turned ? [uv.getY(i), uv.getX(i)] : [uv.getX(i), uv.getY(i)];
    uv.setXY(i, x + across * w, y + up * h);
  }
  return shape;
}
