import { clamp, dice, disc, ease, inter, linear, radial, saved, spring, TAU, type Pen } from './pen';
import type { Sponsor } from './types';

// Ladle: a drink with a hand-written name, whose last letter ends in a ladle
const [PINK, HOT, PLUM, LEMON] = ['#FF5C8A', '#F0134D', '#7A0638', '#FFE23D'];

// The name in one line, like it was written with a wet finger. The small letters are one unit high.
const NAME = new Path2D([
  'M0 -.12C.35 -.5 .56 -1.62 .33 -1.9C.12 -2.1 -.04 -1.7 .02 -1C.08 -.3 .16 0 .42 0C.58 0 .7 -.13 .78 -.3',
  'M1.55 -.76C1.38 -1.02 .85 -1 .8 -.5C.77 -.1 .98 0 1.14 0C1.4 0 1.54 -.42 1.6 -.92C1.5 -.3 1.55 0 1.8 0C1.96 0 2.07 -.12 2.15 -.3',
  'M2.95 -.76C2.78 -1.02 2.25 -1 2.2 -.5C2.17 -.1 2.38 0 2.54 0C2.84 0 2.99 -.6 3.1 -1.98C2.94 -.6 2.92 0 3.2 0C3.35 0 3.46 -.12 3.54 -.28',
  'M3.54 -.28C3.86 -.6 4.03 -1.62 3.81 -1.9C3.6 -2.1 3.45 -1.7 3.5 -1C3.56 -.3 3.64 0 3.9 0C4.08 0 4.22 -.12 4.32 -.36',
  'M4.32 -.36C4.72 -.44 4.98 -.64 4.88 -.84C4.76 -1.04 4.36 -.96 4.32 -.45C4.3 -.1 4.5 0 4.7 0C5 0 5.2 -.2 5.42 -.5',
].join(''));
const WIDE = 5.75;

function word(g: Pen, size: number, color: string, { outline = '', written = 1 } = {}) {
  // The size is the size of capital letters elsewhere
  const s = size * 0.46;
  saved(g, () => {
    g.scale(s, s);
    g.translate(-WIDE / 2, 0.86);
    g.transform(1, 0, -0.14, 1, 0.1, 0);
    g.lineCap = g.lineJoin = 'round';
    for (const [stroke, width] of [[outline, 0.62], [color, 0.32]] as const) {
      if (!stroke) continue;
      g.strokeStyle = g.fillStyle = stroke;
      g.lineWidth = width;
      if (written < 1) g.setLineDash([written * 8, 100]);
      if (!written) continue;
      g.stroke(NAME);
      g.setLineDash([]);
      if (written < 0.75) continue;
      // The ladle at the end
      g.lineWidth = width === 0.62 ? 0.36 : 0.01;
      const cup = new Path2D('M5.1 -.62H5.98C5.98 -.3 5.8 -.1 5.54 -.1C5.28 -.1 5.1 -.3 5.1 -.62Z');
      g.fill(cup);
      g.stroke(cup);
    }
  });
  return WIDE * s;
}

// A can that is 2 high and 1.14 wide
function can(g: Pen) {
  const [w, h] = [0.57, 1];
  const body = new Path2D(`M${-w} ${-h + 0.16}C${-w} ${-h + 0.06} ${-w + 0.07} ${-h} ${-w + 0.1} ${-h}H${w - 0.1}C${w - 0.07} ${-h} ${w} ${-h + 0.06} ${w} ${-h + 0.16}V${h - 0.16}C${w} ${h - 0.06} ${w - 0.07} ${h} ${w - 0.1} ${h}H${-w + 0.1}C${-w + 0.07} ${h} ${-w} ${h - 0.06} ${-w} ${h - 0.16}Z`);
  g.fillStyle = '#E8ECF2';
  g.fill(body);
  g.shadowColor = 'transparent';
  saved(g, () => {
    g.clip(body);
    g.fillStyle = HOT;
    g.fillRect(-w, -h + 0.11, w * 2, h * 2 - 0.22);
    g.fillStyle = LEMON;
    g.fill(new Path2D('M-.6 .28C-.3 -.02 -.1 .5 .2 .3S.5 .12 .6 .2V1H-.6Z'));
    g.fillStyle = '#FF9D1F';
    g.fill(new Path2D('M-.6 .5C-.35 .3 -.1 .74 .2 .54S.5 .4 .6 .46V1H-.6Z'));
    saved(g, () => { g.translate(-0.03, -0.18); g.rotate(-Math.PI / 2.2); word(g, 0.5, '#FFFFFF'); });
    // The shine of the metal
    g.fillStyle = linear(g, [-w, 0], [w, 0], ['rgba(60,0,24,.62)', 'rgba(60,0,24,0)', 'rgba(255,255,255,.62)', 'rgba(255,255,255,0)', 'rgba(60,0,24,.06)', 'rgba(60,0,24,.7)']);
    g.fillRect(-w, -h, w * 2, h * 2);
  });
  disc(g, 0, -h + 0.035, w - 0.09, '#B4BCC8', 0.045);
  disc(g, 0, -h + 0.04, w - 0.15, '#7B8594', 0.028);
  const next = dice(5);
  for (let i = 0; i < 46; i++) {
    const [x, y, r] = [(next() - 0.5) * 1.02, (next() - 0.5) * 1.62, 0.008 + next() * 0.021];
    disc(g, x, y, r, 'rgba(255,255,255,.42)', r * 1.25);
    disc(g, x - r * 0.3, y - r * 0.4, r * 0.35, '#FFFFFF');
  }
}

function wave(g: Pen, w: number, h: number, y: number, high: number, turn: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= w + 12; x += 12) g.lineTo(x, y + Math.sin((x / w) * TAU * 1.3 + turn) * high + Math.sin((x / w) * TAU * 2.7 + turn * 1.7) * high * 0.4);
  g.lineTo(w, h);
  g.fill();
}

export const ladle: Sponsor = {
  id: 'ladle', name: 'Ladle', line: 'The drink that stirs', back: HOT,
  logo: (g, size, color) => word(g, size * 1.24, color),
  scene(g, w, h, t) {
    g.fillStyle = radial(g, w * 0.7, h * 0.4, w * 0.75, ['#FF8FB0', PINK, HOT, '#B80540']);
    g.fillRect(0, 0, w, h);
    // Rays that turn slowly behind the can
    saved(g, () => {
      g.translate(w * 0.79, h * 0.5);
      g.rotate(t * 0.05);
      g.fillStyle = 'rgba(255,255,255,.1)';
      for (let i = 0; i < 12; i++) { g.rotate(TAU / 12); g.beginPath(); g.moveTo(0, 0); g.lineTo(w, -w * 0.12); g.lineTo(w, w * 0.12); g.fill(); }
    });
    const rise = 1 - ease(t, 0, 1.3);
    wave(g, w, h, h * (0.66 + rise * 0.5), h * 0.07, t * 0.8, PLUM);
    wave(g, w, h, h * (0.72 + rise * 0.5), h * 0.065, t + 1.4, '#FF9D1F');
    saved(g, () => {
      const up = spring(t, 0.3, 1.8);
      g.translate(w * 0.8, h * (1.7 - 1.2 * up));
      g.rotate(0.2 + (1 - up) * 0.5 + Math.sin(t * 0.9) * 0.015);
      g.scale(h * 0.43, h * 0.43);
      g.shadowColor = 'rgba(80,0,34,.55)';
      g.shadowBlur = 40;
      g.shadowOffsetX = -14;
      g.shadowOffsetY = 16;
      can(g);
    });
    wave(g, w, h, h * (0.83 + rise * 0.5), h * 0.05, t * 1.2 + 3, LEMON);
    // Drops that jump up when the can comes, and bubbles that go on rising
    const next = dice(21);
    for (let i = 0; i < 26; i++) {
      const [a, far, r] = [-Math.PI * (0.12 + next() * 0.76), 0.35 + next() * 0.55, h * (0.008 + next() * 0.026)];
      const k = clamp((t - 0.62) / 1.1);
      if (k > 0 && k < 1) disc(g, w * 0.8 + Math.cos(a) * far * h * k * 1.3, h * 0.82 + Math.sin(a) * far * h * k * 1.5 + k * k * h * 0.9, r, i % 3 ? LEMON : '#FFFFFF');
      const y = 1 - ((t * (0.05 + next() * 0.06) + next()) % 1);
      disc(g, next() * w, h * (0.84 + y * 0.18), r * 0.4, 'rgba(255,255,255,.75)');
    }
    saved(g, () => {
      g.translate(w * 0.335, h * 0.4);
      g.rotate(-0.06);
      word(g, h * 0.47, '#FFFFFF', { outline: PLUM, written: ease(t, 0.7, 2.2) });
    });
    saved(g, () => {
      g.globalAlpha = ease(t, 1.7, 2.3);
      g.font = inter(h * 0.08, 600);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = PLUM;
      g.fillText('The drink that stirs', w * 0.32, h * 0.925);
    });
  },
};
