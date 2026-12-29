import { clamp, dice, disc, ease, inter, linear, ring, saved, type Pen } from './pen';
import type { Sponsor } from './types';

// Air Porcelain: an airline whose planes are painted like the plates of a grandmother
const [DELFT, CHINA] = ['#1D49B8', '#FDFEFF'];

function words(g: Pen, size: number, color: string) {
  g.font = inter(size * 0.8, 500);
  g.letterSpacing = `${size * 0.2}px`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  const w = g.measureText('AIR PORCELAIN').width - size * 0.2;
  g.fillText('AIR PORCELAIN', -w / 2, size * 0.03);
  g.letterSpacing = '0px';
  return w;
}

// A cup with wings
function badge(g: Pen, r: number, color: string) {
  g.fillStyle = g.strokeStyle = color;
  g.beginPath();
  g.moveTo(-r * 0.42, -r * 0.42);
  g.lineTo(r * 0.42, -r * 0.42);
  g.bezierCurveTo(r * 0.42, r * 0.5, r * 0.2, r * 0.66, 0, r * 0.66);
  g.bezierCurveTo(-r * 0.2, r * 0.66, -r * 0.42, r * 0.5, -r * 0.42, -r * 0.42);
  g.fill();
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.moveTo(side * r * 0.52, -r * 0.4 + i * r * 0.27);
      g.quadraticCurveTo(side * r * (1.1 - i * 0.12), -r * 0.42 + i * r * 0.27, side * r * (1.55 - i * 0.24), -r * 0.78 + i * r * 0.3);
      g.quadraticCurveTo(side * r * (1.3 - i * 0.16), -r * 0.08 + i * r * 0.24, side * r * 0.52, -r * 0.2 + i * r * 0.27);
      g.fill();
    }
  }
}

function flower(g: Pen, x: number, y: number, r: number) {
  g.fillStyle = DELFT;
  for (let i = 0; i < 6; i++) {
    saved(g, () => { g.translate(x, y); g.rotate((i * Math.PI) / 3); g.beginPath(); g.ellipse(0, -r * 0.6, r * 0.25, r * 0.45, 0, 0, 7); g.fill(); });
  }
  disc(g, x, y, r * 0.2, CHINA);
}

// The plane, about 640 long. Its tail is the handle of a cup.
function plane(g: Pen) {
  const body = new Path2D('M-300 -14C-250 -58 -150 -62 0 -62H180C262 -62 318 -32 324 0C318 34 250 52 170 52H-60C-190 52 -286 22 -300 -14Z');
  // The handle
  g.lineCap = 'round';
  ring(g, -262, -92, 62, CHINA, 30, 58);
  ring(g, -262, -92, 62, DELFT, 5, 58);
  g.fillStyle = CHINA;
  g.fill(new Path2D('M-306 -20L-352 -52L-300 -58L-236 -30Z'));
  g.fillStyle = linear(g, [0, -64], [0, 54], ['#FFFFFF', '#F2F7FF', '#A9C3EE']);
  g.fill(body);
  saved(g, () => {
    g.clip(body);
    g.fillStyle = DELFT;
    g.fillRect(-320, 18, 660, 5);
    for (let i = 0; i < 9; i++) flower(g, -206 + i * 54, 38, 17);
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.beginPath();
    g.ellipse(40, -52, 230, 9, 0, 0, 7);
    g.fill();
  });
  // Windows, and the eyes of the pilot
  g.fillStyle = '#12337F';
  for (let i = 0; i < 12; i++) { g.beginPath(); g.roundRect(-170 + i * 31, -26, 15, 23, 7); g.fill(); }
  g.fill(new Path2D('M236 -42C268 -36 290 -24 298 -12L240 -14Z'));
  // The near wing, with an engine
  g.fillStyle = linear(g, [-60, 0], [-10, 150], ['#FFFFFF', '#8FB0E6']);
  g.fill(new Path2D('M70 10L-104 146C-116 156 -140 156 -146 146L-60 6Z'));
  g.fillStyle = DELFT;
  g.fill(new Path2D('M-72 122L-104 146C-116 156 -140 156 -146 146L-132 122Z'));
  g.fillStyle = CHINA;
  g.beginPath();
  g.roundRect(-34, 66, 92, 40, 20);
  g.fill();
  disc(g, 52, 86, 10, DELFT, 19);
}

function cloud(g: Pen, x: number, y: number, s: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  for (const [dx, dy, r] of [[-1.5, 0.2, 0.6], [-0.7, -0.25, 0.85], [0.35, -0.5, 1.05], [1.3, -0.05, 0.8], [2, 0.3, 0.5]] as const) {
    g.moveTo(x + dx * s + r * s, y + dy * s);
    g.arc(x + dx * s, y + dy * s, r * s, 0, 7);
  }
  g.rect(x - 1.9 * s, y, 4.2 * s, 6 * s);
  g.fill();
}

export const porcelain: Sponsor = {
  id: 'porcelain', name: 'Air Porcelain', line: 'Fly carefully', back: '#1B55C4',
  logo(g, size, color) {
    g.font = inter(size * 0.8, 500);
    g.letterSpacing = `${size * 0.2}px`;
    const w = g.measureText('AIR PORCELAIN').width - size * 0.2;
    const r = size * 0.6;
    const all = r * 3.1 + size * 0.3 + w;
    saved(g, () => { g.translate(-all / 2 + r * 1.55, 0); badge(g, r, color); });
    saved(g, () => { g.translate(all / 2 - w / 2, 0); words(g, size, color); });
    return all;
  },
  scene(g, w, h, t) {
    g.fillStyle = linear(g, [0, 0], [w * 0.2, h], ['#0D2F8E', '#2B6FE0', '#7DB9FF', '#E4F2FF']);
    g.fillRect(0, 0, w, h);
    disc(g, w * 0.9, h * 0.16, h * 0.4, 'rgba(255,255,255,.12)');
    disc(g, w * 0.9, h * 0.16, h * 0.24, 'rgba(255,255,255,.16)');
    disc(g, w * 0.9, h * 0.16, h * 0.115, '#FFF6D8');
    const next = dice(9);
    for (let i = 0; i < 6; i++) cloud(g, ((i * 0.21 + t * 0.004) % 1.3) * w - w * 0.1, h * (0.8 + next() * 0.08), h * (0.1 + next() * 0.05), 'rgba(255,255,255,.55)');
    // The plane comes in from below, and goes on rocking in the wind
    const k = ease(t, 0, 2.3);
    const x = w * (0.02 + 0.65 * k);
    const y = h * (0.94 - 0.44 * k) + Math.sin(t * 1.5) * h * 0.012;
    g.strokeStyle = linear(g, [x - w * 0.75, y], [x - w * 0.1, y], ['rgba(255,255,255,0)', 'rgba(255,255,255,.75)']);
    g.lineCap = 'round';
    g.lineWidth = h * 0.028;
    for (const off of [0.02, 0.09]) {
      g.beginPath();
      g.moveTo(x - w * 0.75, y + h * (0.55 + off));
      g.quadraticCurveTo(x - w * 0.35, y + h * (0.28 + off), x - w * 0.1, y + h * off);
      g.stroke();
    }
    saved(g, () => {
      g.translate(x, y);
      g.rotate(-0.15 + (1 - k) * -0.16 + Math.sin(t * 1.1) * 0.012);
      const s = h / 640;
      g.scale(s, s);
      g.shadowColor = 'rgba(10,40,120,.35)';
      g.shadowBlur = 24;
      g.shadowOffsetY = 20;
      plane(g);
    });
    for (let i = 0; i < 6; i++) cloud(g, ((i * 0.22 + 0.06 + t * 0.012) % 1.35) * w - w * 0.12, h * (0.97 + next() * 0.05), h * (0.11 + next() * 0.06), '#FFFFFF');
    saved(g, () => {
      g.globalAlpha = clamp((t - 0.9) * 1.6);
      g.translate(w * 0.265, h * 0.27);
      words(g, h * 0.115, '#FFFFFF');
      g.font = inter(h * 0.078, 500);
      g.textAlign = 'center';
      g.fillText('Fly carefully', 0, h * 0.165);
    });
  },
};
