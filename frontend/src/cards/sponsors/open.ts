import { COBALT, goldPaint, waves } from '../surfaces';
import { dice, ease, four, grotesk, inter, linear, radial, saved, spring, TAU, type Pen } from './pen';

// The board of the event itself
const [LIME, INK] = ['#D4FF3A', '#10140A'];

// The bowl of the app with its three toys, about 86 wide
export function bowlLogo(g: Pen, size: number, body: string | CanvasGradient, toys: string, hop = 0) {
  const s = size / 86;
  saved(g, () => {
    g.scale(s, s);
    g.translate(-48, -54);
    const up = (i: number) => -Math.abs(Math.sin(hop * 3 + i)) * 9 * Math.exp(-hop * 0.9);
    g.fillStyle = toys;
    g.beginPath();
    g.arc(31, 43 + up(0), 11, 0, TAU);
    g.fill();
    saved(g, () => { g.translate(51, 34 + up(1.2)); g.rotate(-0.244); g.fillStyle = body; g.beginPath(); g.roundRect(-11, -11, 22, 22, 5.5); g.fill(); });
    g.strokeStyle = toys;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(68, 45 + up(2.4), 8, 0, TAU);
    g.stroke();
    g.fillStyle = body;
    g.fill(new Path2D('M10 52H86A38 30 0 0 1 10 52Z'));
    g.beginPath();
    g.roundRect(35, 83, 26, 6, 3);
    g.fill();
  });
}

// The prize: a porcelain bowl on a golden foot, with cobalt waves around it. Drawn around its middle, 300 high.
function trophy(g: Pen, t: number) {
  const metal = goldPaint(g, -110, -40, 110, 130);
  g.fillStyle = metal;
  g.fill(new Path2D('M-22 66 C-16 92 -30 108 -62 122 H62 C30 108 16 92 22 66 Z'));
  g.beginPath();
  g.roundRect(-74, 120, 148, 18, 6);
  g.fill();
  g.strokeStyle = metal;
  g.lineWidth = 13;
  for (const side of [-1, 1]) saved(g, () => { g.scale(side, 1); g.stroke(new Path2D('M112 -28 C168 -34 166 38 84 42')); });
  const bowl = new Path2D('M-122 -46 H122 C122 28 74 74 0 74 C-74 74 -122 28 -122 -46 Z');
  g.fillStyle = radial(g, -40, -20, 210, ['#FFFFFF', '#F4EFE2', '#BDB7AC']);
  g.fill(bowl);
  saved(g, () => { g.clip(bowl); g.translate(-130, 6); waves(g, 260, 80, 25, COBALT, 0.1); });
  // Light travels over the glaze
  saved(g, () => {
    g.clip(bowl);
    const x = -260 + ((t * 0.32) % 1.6) * 420;
    g.fillStyle = linear(g, [x, 0], [x + 120, 40], ['rgba(255,255,255,0)', 'rgba(255,255,255,.75)', 'rgba(255,255,255,0)']);
    g.fillRect(-130, -50, 260, 130);
  });
  g.fillStyle = metal;
  g.beginPath();
  g.roundRect(-130, -56, 260, 18, 9);
  g.fill();
}

export function openScene(g: Pen, w: number, h: number, t: number, line: string) {
  g.fillStyle = radial(g, w * 0.22, h * 0.48, w * 0.95, ['#2A55E6', '#16308F', '#081240']);
  g.fillRect(0, 0, w, h);
  // Rays turn slowly behind the prize
  saved(g, () => {
    g.translate(w * 0.215, h * 0.47);
    g.rotate(t * 0.05);
    g.fillStyle = radial(g, 0, 0, w * 0.6, ['rgba(255,226,160,.3)', 'rgba(255,226,160,0)']);
    const open = ease(t, 0, 1.1);
    for (let i = 0; i < 16; i++) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, w * 0.6 * open, (i * TAU) / 16, ((i + 0.42) * TAU) / 16); g.fill(); }
  });
  saved(g, () => {
    g.globalAlpha = 0.16;
    g.beginPath();
    g.rect(0, h * 0.8, w, h * 0.2);
    g.clip();
    g.translate(0, h * 0.8);
    waves(g, w, h * 0.2, h * 0.095, '#C9D8FF', 0.08);
  });
  saved(g, () => {
    g.translate(w * 0.215, h * 0.47);
    const s = spring(t, 0.05, 1.2) * h * 0.00275;
    g.scale(s, s);
    trophy(g, t);
  });
  // Gold dust
  const next = dice(61);
  for (let i = 0; i < 26; i++) {
    const [x, y, slow, phase] = [next() * w * 0.44, next(), 0.02 + next() * 0.04, next() * 6];
    const up = (((y - t * slow) % 1) + 1) % 1;
    g.globalAlpha = (0.25 + 0.75 * Math.sin(t * 1.4 + phase) ** 2) * ease(t, 0.5, 1.5);
    four(g, x, up * h, h * (0.008 + (i % 4) * 0.005), '#FFE3A1');
  }
  g.globalAlpha = 1;
  saved(g, () => {
    g.globalAlpha = ease(t, 0.35, 0.9);
    g.translate(w * 0.405 + (1 - ease(t, 0.35, 1.2)) * w * 0.08, 0);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = grotesk(h * 0.232);
    g.letterSpacing = `${-h * 0.012}px`;
    g.fillStyle = '#FFFFFF';
    g.fillText('BOWL', 0, h * 0.335);
    const wide = g.measureText('BOWL ').width;
    g.fillStyle = goldPaint(g, wide, h * 0.2, wide + h * 0.6, h * 0.44);
    g.fillText('Open', wide, h * 0.335);
    g.letterSpacing = '0px';
    g.font = inter(h * 0.088, 600);
    const long = g.measureText(line).width + h * 0.16;
    g.fillStyle = LIME;
    g.beginPath();
    g.roundRect(h * 0.015, h * 0.55, long * ease(t, 0.8, 1.5), h * 0.165, h * 0.04);
    g.fill();
    g.clip();
    g.fillStyle = INK;
    g.fillText(line, h * 0.095, h * 0.637);
  });
}
