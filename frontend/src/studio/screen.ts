import { apiAsset } from '../config';
import { colorOf, initial } from '../constants/players';
import type { AvatarData } from '../components/Avatar';
import { formatNumber } from '../constants/trivia';
import type { Stick } from '../../../shared/trivia';
import { blob, BONE, fit, font, INK, LIME, PANEL, ROW, wrap } from './parts';

// The pictures on the big screen of the studio, and the faces of the players in all of its pictures

export interface Person extends AvatarData {
  me: boolean;
  score: number;
  // Has answered the question
  locked: boolean;
  boost: number;
}

export const nameOf = (who: Person) => (who.me ? 'You' : who.username);
export const colorOfPerson = (who: Person) => colorOf(who);

// ---------- Faces ----------
const pictures = new Map<string, HTMLImageElement>();

// Own profile pictures are drawn when they have been read; until then the player has the first letter of the name
export function loadFaces(people: readonly AvatarData[], onReady: () => void) {
  for (const { avatarImage } of people) {
    if (!avatarImage || pictures.has(avatarImage)) continue;
    const image = new Image();
    // The picture comes from the address of the server. Without this the browser would not give the finished screen to the
    // graphics card.
    image.crossOrigin = 'anonymous';
    image.onload = () => { pictures.set(avatarImage, image); onReady(); };
    image.src = apiAsset(avatarImage);
  }
}

// The profile picture of a player as in the rest of the app: an own picture, an emoji or a letter
export function drawFace(g: CanvasRenderingContext2D, who: AvatarData, x: number, y: number, r: number, background = colorOf(who)) {
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = background;
  g.fill();
  const picture = who.avatarImage ? pictures.get(who.avatarImage) : undefined;
  if (picture) {
    g.clip();
    const side = Math.min(picture.width, picture.height);
    g.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, x - r, y - r, r * 2, r * 2);
  } else {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = INK;
    if (who.avatarEmoji) { g.font = `${r * 1.15}px system-ui, sans-serif`; g.fillText(who.avatarEmoji, x, y + r * 0.08); }
    else { g.font = font(r * 1.05); g.fillText(initial(who.username), x, y + r * 0.06); }
  }
  g.restore();
}

// ---------- The big screen ----------
export interface ScreenState {
  title?: string;
  sub?: string;
  // One thing in the biggest letters
  big?: boolean;
  // A lime screen: a win, or the name of the show
  win?: boolean;
  // A red screen: a wrong answer
  lose?: boolean;
  options?: string[];
  right?: number[];
  // Who chose each option
  picks?: Person[][];
  clues?: string[];
  // Four things in the right order, with the numbers behind it
  ranked?: { name: string; value: string }[];
  stick?: Stick;
  answer?: number;
  guesses?: { who: Person; value: number }[];
  // How far the guesses have dropped on the stick (0–1)
  drop?: number;
  // Who chooses after whom
  turns?: { who: Person; note?: string }[];
}

export const SCREEN_SIZE = { w: 1280, h: 560 };
const DIM = '#7d8371';
const RED = '#FF6B5E';

function drawTitle(g: CanvasRenderingContext2D, s: ScreenState, w: number, h: number) {
  const list = s.clues ?? s.ranked;
  let size = s.big ? 170 : s.stick || list ? 60 : s.turns ? 80 : 92;
  const room = list ? 130 : s.stick ? 190 : s.sub || s.options ? 235 : h - 90;
  g.font = font(size);
  let lines = wrap(g, s.title!, w - 110);
  while ((lines.length * size * 1.08 > room || lines.some(l => g.measureText(l).width > w - 60)) && size > 30) {
    size -= 4;
    g.font = font(size);
    lines = wrap(g, s.title!, w - 110);
  }
  // A long question on top of the stick starts at the edge of the screen and grows downwards
  const middle = s.stick ? Math.max(66, 22 + lines.length * size * 0.54) : list ? 82 : s.turns ? 76 : s.options ? 140 : s.sub ? h / 2 - 44 : h / 2;
  const onColor = s.win || s.lose;
  g.fillStyle = onColor ? INK : BONE;
  lines.forEach((line, i) => g.fillText(line, w / 2, middle + (i - (lines.length - 1) / 2) * size * 1.08));
  if (s.sub && !s.turns && !list && !s.options) {
    g.fillStyle = onColor ? INK : LIME;
    fit(g, s.sub, w - 90, s.big ? 92 : 56, s.big ? 700 : 600);
    g.fillText(s.sub, w / 2, h / 2 + lines.length * size * 0.54 + 26);
  }
}

function drawTurns(g: CanvasRenderingContext2D, turns: NonNullable<ScreenState['turns']>, sub: string | undefined, w: number, h: number) {
  const cell = Math.min(250, (w - 70) / turns.length);
  const x0 = (w - cell * turns.length) / 2;
  turns.forEach(({ who, note }, i) => {
    const x = x0 + i * cell;
    const c = x + cell / 2;
    const first = i === 0;
    blob(g, x + 8, 136, cell - 16, 318, 30, first ? LIME : ROW);
    drawFace(g, who, c, 224, 62);
    g.fillStyle = first ? INK : BONE;
    fit(g, nameOf(who), cell - 36, 54);
    g.fillText(nameOf(who), c, 334);
    g.fillStyle = first ? INK : '#B4B9A7';
    fit(g, note ?? `${i + 1}.`, cell - 36, 44, 600);
    g.fillText(note ?? `${i + 1}.`, c, 402);
  });
  if (!sub) return;
  g.fillStyle = BONE;
  g.font = font(44, 600);
  g.fillText(sub, w / 2, h - 48);
}

function drawOptions(g: CanvasRenderingContext2D, { options, right, picks }: ScreenState, w: number, h: number) {
  const list = options!;
  const columns = list.length > 4 ? 3 : 2;
  const cell = (w - 90 - (columns - 1) * 22) / columns;
  const rows = Math.ceil(list.length / columns);
  const tall = 118;
  list.forEach((option, i) => {
    const x = 45 + (i % columns) * (cell + 22);
    const y = h - 16 - (rows - Math.floor(i / columns)) * (tall + 20);
    const good = right?.includes(i);
    blob(g, x, y, cell, tall, 24, right ? (good ? LIME : '#1F2419') : '#2F3527');
    g.fillStyle = right ? (good ? INK : DIM) : BONE;
    fit(g, option, cell - 36, 52);
    g.fillText(option, x + cell / 2, y + tall / 2 + 3);
    // The faces sit on the upper edge of the option that they chose
    picks?.[i]?.forEach((who, n, all) => {
      const fx = x + cell - 34 - (all.length - 1 - n) * 44;
      g.beginPath();
      g.arc(fx, y + 4, 29, 0, Math.PI * 2);
      g.fillStyle = who.me ? BONE : PANEL;
      g.fill();
      drawFace(g, who, fx, y + 4, 24);
    });
  });
}

function drawClues(g: CanvasRenderingContext2D, clues: string[], w: number) {
  [0, 1, 2].forEach(i => {
    const y = 158 + i * 128;
    const clue = clues[i];
    const newest = i === clues.length - 1;
    blob(g, 45, y, w - 90, 112, 24, clue ? (newest ? '#3A4230' : ROW) : '#171B11');
    g.fillStyle = clue ? BONE : DIM;
    fit(g, clue ?? `Clue ${i + 1}`, w - 150, 50, clue ? 700 : 600);
    g.fillText(clue ?? `Clue ${i + 1}`, w / 2, y + 58);
  });
}

function drawRanked(g: CanvasRenderingContext2D, ranked: NonNullable<ScreenState['ranked']>, w: number) {
  ranked.forEach(({ name, value }, i) => {
    const y = 154 + i * 98;
    blob(g, 45, y, w - 90, 86, 22, i === 0 ? LIME : ROW);
    g.fillStyle = i === 0 ? INK : BONE;
    g.textAlign = 'left';
    g.font = font(50);
    g.fillText(`${i + 1}.`, 78, y + 46);
    fit(g, name, w - 520, 50);
    g.fillText(name, 156, y + 46);
    g.textAlign = 'right';
    fit(g, value, 330, 46, 600);
    g.fillText(value, w - 78, y + 46);
    g.textAlign = 'center';
  });
}

// Lines with round numbers, however long the stick is
function scale({ min, max, step }: Stick) {
  const span = max - min;
  const nice = (wanted: number) => {
    const power = 10 ** Math.floor(Math.log10(wanted));
    return [1, 2, 5, 10].map(n => n * power).find(n => n >= wanted) ?? wanted;
  };
  const big = Math.max(step, nice(span / 7));
  return { big, small: Math.max(step, big / 5) };
}

function drawStick(g: CanvasRenderingContext2D, { stick, answer, guesses = [], drop = 1 }: ScreenState, w: number) {
  const { min, max } = stick!;
  const x0 = 90;
  const x1 = w - 90;
  const y = 326;
  const place = (v: number) => x0 + ((x1 - x0) * (v - min)) / (max - min);
  blob(g, x0 - 30, y, x1 - x0 + 60, 84, 16, BONE);
  const { big, small } = scale(stick!);
  g.fillStyle = '#5b6150';
  for (let i = Math.ceil(min / small); i * small <= max + 1e-9; i++) {
    const v = i * small;
    const isBig = Math.abs(v / big - Math.round(v / big)) < 1e-6;
    g.fillRect(place(v) - 1.5, y, 3, isBig ? 34 : 18);
  }
  g.font = font(30);
  g.fillStyle = INK;
  for (let i = Math.ceil(min / big); i * big <= max + 1e-9; i++) g.fillText(formatNumber(i * big, { year: stick!.year }), place(i * big), y + 60);
  if (answer === undefined) return;
  const seen = (i: number) => {
    const a = Math.min(1, Math.max(0, (drop * 1.35 - (i / guesses.length) * 0.8) / 0.3));
    return 1 - (1 - a) ** 3;
  };
  // Guesses close to each other are piled up
  const piles = new Map<number, number>();
  guesses.forEach(({ who, value }, i) => {
    const a = seen(i);
    if (!a) return;
    const slot = Math.round(place(value) / 74);
    const level = piles.get(slot) ?? 0;
    piles.set(slot, level + 1);
    const cy = y - 44 - level * 66 - (1 - a) * 90;
    g.globalAlpha = a;
    g.beginPath();
    g.arc(place(value), cy, 34, 0, Math.PI * 2);
    g.fillStyle = who.me ? BONE : PANEL;
    g.fill();
    drawFace(g, who, place(value), cy, 28);
    g.globalAlpha = 1;
  });
  if (drop < 1) return;
  const text = formatNumber(answer, stick!);
  g.fillStyle = LIME;
  g.fillRect(place(answer) - 6, y - 14, 12, 130);
  g.font = font(70);
  const wide = Math.max(208, g.measureText(text).width + 56);
  const x = Math.max(24 + wide / 2, Math.min(w - 24 - wide / 2, place(answer)));
  blob(g, x - wide / 2, y + 104, wide, 96, 20, LIME);
  g.fillStyle = INK;
  g.fillText(text, x, y + 156);
}

export function paintScreen(g: CanvasRenderingContext2D, w: number, h: number, s: ScreenState) {
  blob(g, 0, 0, w, h, 34, s.win ? LIME : s.lose ? RED : PANEL);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (s.title) drawTitle(g, s, w, h);
  if (s.turns) drawTurns(g, s.turns, s.sub, w, h);
  if (s.options) drawOptions(g, s, w, h);
  if (s.clues) drawClues(g, s.clues, w);
  if (s.ranked) drawRanked(g, s.ranked, w);
  if (s.stick) drawStick(g, s, w);
}

// The next picture comes over the old one as a slanting edge of light
export function paintWipe(g: CanvasRenderingContext2D, w: number, h: number, old: ScreenState, next: ScreenState, progress: number) {
  paintScreen(g, w, h, old);
  const edge = -160 + (w + 320) * progress;
  const slant = (a: number, b: number) => {
    g.beginPath();
    g.moveTo(a - 60, h);
    g.lineTo(a + 60, 0);
    g.lineTo(b + 60, 0);
    g.lineTo(b - 60, h);
    g.closePath();
  };
  g.save();
  slant(-400, edge);
  g.clip();
  paintScreen(g, w, h, next);
  g.restore();
  if (progress >= 1) return;
  g.save();
  g.beginPath();
  g.roundRect(0, 0, w, h, 34);
  g.clip();
  slant(edge - 26, edge + 46);
  g.fillStyle = LIME;
  g.fill();
  g.restore();
}
