import { bowlLogo } from './sponsors/open';
import { disc, grotesk, linear, radial, ring, saved, TAU, type Pen } from './sponsors/pen';
import { SUITS } from './suits';
import { COBALT, goldPaint, IVORY, waves } from './surfaces';

// The pictures of the playing cards. A card is 'Kh' or 'Ts': the rank and the first letter of the suit.

export const CARD_PX = { w: 480, h: 672 };
export const CARD_RATIO = CARD_PX.h / CARD_PX.w;
const PAPER = '#FCFAF3';
// The dark and the light tone of the two colours
const INKS = { red: ['#A3101F', '#D8202F', '#F0525A'], black: ['#0C0F1C', '#1B2036', '#46506F'] } as const;
type Inks = (typeof INKS)[keyof typeof INKS];

export function suit(g: Pen, which: string, x: number, y: number, size: number) {
  saved(g, () => { g.translate(x, y); g.scale(size / 24, size / 24); g.fill(new Path2D(SUITS[which])); });
}

// The court cards are porcelain bowls of the royal family: the jack has a cap with a feather, the queen a tiara and the king a
// crown. Drawn around the middle of the bowl's edge, 200 wide.
function hat(g: Pen, rank: string, inks: Inks) {
  const paint = goldPaint(g, -80, -90, 80, 0);
  const jewel = (x: number, y: number, r: number) => { disc(g, x, y, r + 3, paint); disc(g, x, y, r, radial(g, x - r * 0.3, y - r * 0.4, r * 1.3, ['#FFFFFF', inks[2], inks[0]])); };
  g.fillStyle = paint;
  g.strokeStyle = 'rgba(90,55,8,.55)';
  g.lineWidth = 3;
  const shape = (d: string) => { const p = new Path2D(d); g.fill(p); g.stroke(p); };
  if (rank === 'K') {
    shape('M-70 4 L-84 -78 L-42 -44 L0 -104 L42 -44 L84 -78 L70 4 Z');
    for (const [x, y] of [[-84, -84], [0, -110], [84, -84]] as const) jewel(x, y, 9);
    g.fillStyle = 'rgba(120,76,14,.3)';
    g.fillRect(-71, -14, 142, 5);
    for (const x of [-42, 0, 42]) jewel(x, -27 + Math.abs(x) * 0.12, 8);
  } else if (rank === 'Q') {
    shape('M-74 4 Q-78 -34 -58 -58 Q-46 -34 -30 -40 Q-20 -84 0 -98 Q20 -84 30 -40 Q46 -34 58 -58 Q78 -34 74 4 Z');
    jewel(0, -54, 14);
    for (const x of [-52, 52]) jewel(x, -24, 8);
    for (const x of [-26, 26]) jewel(x, -16, 6);
  } else {
    // The feather is behind the cap
    saved(g, () => {
      g.fillStyle = linear(g, [30, -120], [70, -20], [inks[2], inks[1]]);
      g.fill(new Path2D('M36 -30 C30 -84 58 -122 104 -122 C96 -84 78 -52 50 -26 Z'));
      g.strokeStyle = PAPER;
      g.lineWidth = 3.5;
      g.stroke(new Path2D('M44 -32 C52 -70 70 -98 96 -114'));
    });
    g.fillStyle = paint;
    shape('M-72 4 C-76 -50 -40 -74 4 -70 C48 -66 74 -40 74 4 Z');
    g.fillStyle = inks[1];
    g.fill(new Path2D('M-73 -20 Q0 -36 74 -18 L74 -2 Q0 -18 -73 -2 Z'));
    jewel(42, -24, 9);
  }
}

function court(g: Pen, rank: string, inks: Inks) {
  // The collar behind the bowl
  g.fillStyle = linear(g, [0, 40], [0, 170], [inks[2], inks[0]]);
  g.fill(new Path2D('M-118 172 C-108 116 -66 92 0 92 C66 92 108 116 118 172 Z'));
  g.strokeStyle = goldPaint(g, -118, 90, 118, 172);
  g.lineWidth = 6;
  g.stroke(new Path2D('M-118 172 C-108 116 -66 92 0 92 C66 92 108 116 118 172'));

  const bowl = new Path2D('M-104 0 H104 C104 74 62 122 0 122 C-62 122 -104 74 -104 0 Z');
  g.fillStyle = radial(g, -34, 22, 170, ['#FFFFFF', '#F6F0E2', '#CFC5B2']);
  g.fill(bowl);
  // The painting on the bowl
  saved(g, () => {
    g.clip(bowl);
    g.translate(-120, 74);
    g.globalAlpha = 0.9;
    waves(g, 240, 60, 26, inks[1], 0.085);
  });
  saved(g, () => { g.clip(bowl); g.fillStyle = 'rgba(255,255,255,.55)'; g.fill(new Path2D('M-90 14 C-88 52 -70 82 -46 98 C-66 72 -76 44 -76 14 Z')); });
  hat(g, rank, inks);
  g.fillStyle = goldPaint(g, -108, 0, 108, 0);
  g.beginPath();
  g.roundRect(-110, -7, 220, 17, 8.5);
  g.fill();

  // The face
  for (const x of [-32, 32]) {
    disc(g, x, 38, 12.5, '#12141F', 14);
    disc(g, x + 4, 33, 4.5, '#FFFFFF');
    if (rank === 'Q') {
      g.strokeStyle = '#12141F';
      g.lineWidth = 4;
      g.lineCap = 'round';
      for (const k of [0, 1, 2]) { const s = Math.sign(x); g.beginPath(); g.moveTo(x + s * (7 + k * 3), 27 + k * 5); g.lineTo(x + s * (15 + k * 3), 19 + k * 6); g.stroke(); }
    }
    disc(g, x * 1.75, 56, 11, 'rgba(235,96,96,.34)', 7);
  }
  g.strokeStyle = g.fillStyle = '#12141F';
  g.lineCap = 'round';
  g.lineWidth = 5;
  if (rank === 'K') {
    g.fill(new Path2D('M0 56 C-10 48 -34 50 -44 64 C-28 64 -14 70 0 62 C14 70 28 64 44 64 C34 50 10 48 0 56 Z'));
  } else if (rank === 'Q') {
    g.fillStyle = inks[1];
    g.fill(new Path2D('M-13 58 Q-6 53 0 57 Q6 53 13 58 Q0 72 -13 58 Z'));
  } else g.stroke(new Path2D('M-14 56 Q2 72 19 54'));
}

export function drawFace(g: Pen, card: string) {
  const { w, h } = CARD_PX;
  const rank = card[0]!;
  const which = card[1]!;
  const inks = INKS['hd'.includes(which) ? 'red' : 'black'];
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  g.fillStyle = inks[1];
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.font = grotesk(w * 0.42);
  g.letterSpacing = `${-w * 0.03}px`;
  const index = (n: string) => g.fillText(n, w * 0.065, h * 0.268);
  index(rank === 'T' ? '10' : rank);
  g.letterSpacing = '0px';
  suit(g, which, w * 0.075, h * 0.3, w * 0.25);

  if ('JQK'.includes(rank)) {
    saved(g, () => {
      // A panel in the colour of the card with rays behind the figure
      const box = [w * 0.375, h * 0.06, w * 0.565, h * 0.88, w * 0.04] as const;
      g.beginPath();
      g.roundRect(...box);
      g.fillStyle = linear(g, [0, 0], [0, h], [inks[1], inks[0]]);
      g.fill();
      saved(g, () => {
        g.clip();
        g.translate(w * 0.657, h * 0.56);
        g.fillStyle = 'rgba(255,255,255,.075)';
        for (let i = 0; i < 18; i++) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, h, (i * TAU) / 18, ((i + 0.5) * TAU) / 18); g.fill(); }
        g.scale(w * 0.00235, w * 0.00235);
        court(g, rank, inks);
      });
      g.strokeStyle = goldPaint(g, box[0], box[1], box[0] + box[2], box[1] + box[3]);
      g.lineWidth = w * 0.011;
      g.stroke();
    });
    return;
  }
  // The others have one big suit with a lighter edge inside
  const size = w * (rank === 'A' ? 0.72 : 0.6);
  const [x, y] = [w * 0.93 - size, h * 0.95 - size];
  g.fillStyle = linear(g, [x, y], [x + size, y + size], [inks[2], inks[1], inks[0]]);
  suit(g, which, x, y, size);
  saved(g, () => {
    g.translate(x, y);
    g.scale(size / 24, size / 24);
    const path = new Path2D(SUITS[which]);
    g.clip(path);
    if (rank === 'A') saved(g, () => { g.scale(0.05, 0.05); waves(g, 480, 480, 46, 'rgba(255,236,190,.42)', 0.075); });
    g.strokeStyle = rank === 'A' ? '#E8BC63' : 'rgba(255,255,255,.3)';
    g.lineWidth = rank === 'A' ? 1.1 : 0.7;
    g.stroke(path);
  });
}

// Waves in a golden frame, like the bottom of a plate: the light, the middle and the dark tone, the lines, and the seal
export interface BackInks { tones: readonly [string, string, string]; lines: string; seal: readonly [string, string] }
const BLUE: BackInks = { tones: ['#3159D6', COBALT, '#0F2470'], lines: 'rgba(226,234,255,.62)', seal: ['#2C52CC', '#142E8C'] };
// The pack of the kitchen
export const RED: BackInks = { tones: ['#D94A35', '#B22A20', '#6B120D'], lines: 'rgba(255,226,206,.55)', seal: ['#3A2016', '#1E0F09'] };
export function drawBack(g: Pen, { tones, lines, seal }: BackInks = BLUE) {
  const { w, h } = CARD_PX;
  g.fillStyle = IVORY;
  g.fillRect(0, 0, w, h);
  const inside = w * 0.06;
  g.beginPath();
  g.roundRect(inside, inside, w - inside * 2, h - inside * 2, w * 0.055);
  g.fillStyle = radial(g, w / 2, h / 2, h * 0.62, [...tones]);
  g.fill();
  saved(g, () => { g.clip(); waves(g, w, h, w * 0.088, lines, 0.075); });
  g.strokeStyle = goldPaint(g, 0, 0, w, h);
  g.lineWidth = w * 0.014;
  g.stroke();
  disc(g, w / 2, h / 2, w * 0.265, goldPaint(g, w * 0.2, h * 0.3, w * 0.8, h * 0.7));
  disc(g, w / 2, h / 2, w * 0.247, radial(g, w * 0.46, h * 0.46, w * 0.3, [...seal]));
  ring(g, w / 2, h / 2, w * 0.218, 'rgba(232,188,99,.7)', w * 0.005);
  saved(g, () => { g.translate(w / 2, h / 2 + 5); bowlLogo(g, w * 0.3, '#FFFFFF', '#D4FF3A'); });
}
