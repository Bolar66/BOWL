import { clamp, dice, disc, ease, grotesk, inter, linear, ring, saved, TAU, type Pen } from './pen';
import type { Sponsor } from './types';

// Dishwave: washing-up liquid, sold like surfing
const [DEEP, SEA, FOAM] = ['#004C6D', '#00A7A5', '#F2FFFC'];

// Fat round letters that ride on a wave
function word(g: Pen, size: number, color: string, { t = 0, high = 0.07, edge = '' } = {}) {
  g.font = grotesk(size);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const letters = [...'Dishwave'];
  const gap = size * 0.075;
  const wide = letters.map(l => g.measureText(l).width + gap);
  const w = wide.reduce((a, b) => a + b, -gap);
  const draw = (fill: string, fat: number, dy = 0) => {
    let x = -w / 2;
    g.fillStyle = g.strokeStyle = fill;
    g.lineWidth = fat;
    letters.forEach((l, i) => {
      const turn = i * 0.85 - t * 2;
      saved(g, () => {
        g.translate(x + wide[i]! / 2, Math.sin(turn) * size * high + dy);
        g.rotate(Math.cos(turn) * high * 0.9);
        g.strokeText(l, -wide[i]! / 2 + gap / 2, 0);
        g.fillText(l, -wide[i]! / 2 + gap / 2, 0);
      });
      x += wide[i]!;
    });
  };
  if (edge) { draw(edge, size * 0.32, size * 0.05); draw(edge, size * 0.32); }
  draw(color, size * 0.055);
  return w;
}

function drop(g: Pen, r: number, color: string, eye: string) {
  g.fillStyle = color;
  g.fill(new Path2D(`M0 ${-r}C${r * 0.5} ${-r * 0.35} ${r * 0.8} ${r * 0.05} ${r * 0.8} ${r * 0.35}A${r * 0.8} ${r * 0.7} 0 0 1 ${-r * 0.8} ${r * 0.35}C${-r * 0.8} ${r * 0.05} ${-r * 0.5} ${-r * 0.35} 0 ${-r}Z`));
  g.strokeStyle = eye;
  g.lineWidth = r * 0.17;
  g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i <= 12; i++) g.lineTo(-r * 0.5 + (i / 12) * r, r * 0.36 + Math.sin((i / 12) * TAU) * r * 0.16);
  g.stroke();
}

function bubble(g: Pen, x: number, y: number, r: number) {
  disc(g, x, y, r, 'rgba(255,255,255,.16)');
  ring(g, x, y, r, 'rgba(255,255,255,.78)', r * 0.07);
  g.strokeStyle = '#FFFFFF';
  g.lineCap = 'round';
  g.lineWidth = r * 0.15;
  g.beginPath();
  g.arc(x, y, r * 0.68, Math.PI * 1.05, Math.PI * 1.42);
  g.stroke();
}

// A plate seen from the side of its face, standing on the wave like a surfer's board
function plate(g: Pen, r: number) {
  saved(g, () => {
    g.scale(1, 0.42);
    disc(g, 0, r * 0.2, r, '#8FC9D6');
    disc(g, 0, 0, r, '#FFFFFF');
    ring(g, 0, 0, r * 0.84, '#FF7A4D', r * 0.08);
    disc(g, 0, r * 0.03, r * 0.6, '#D9F1F4');
    disc(g, 0, r * 0.08, r * 0.56, '#FFFFFF');
  });
}

// The big wave: it stands up on the right and curls over
const CURL = 'M-40 420V330C180 250 380 330 590 300C800 268 846 40 1010 6C1150 -24 1290 60 1310 190C1262 118 1170 104 1108 156C1040 214 1064 330 1180 372L1300 420Z';

export const dishwave: Sponsor = {
  id: 'dishwave', name: 'Dishwave', line: 'Clean hands win', back: SEA,
  logo(g, size, color) {
    g.font = grotesk(size);
    const w = [...'Dishwave'].reduce((sum, l) => sum + g.measureText(l).width + size * 0.075, -size * 0.075);
    const r = size * 0.62;
    const all = r * 1.6 + size * 0.42 + w;
    saved(g, () => { g.translate(-all / 2 + r * 0.8, 0); drop(g, r, color, DEEP); });
    saved(g, () => { g.translate(all / 2 - w / 2, 0); word(g, size, color); });
    return all;
  },
  scene(g, w, h, t) {
    g.fillStyle = linear(g, [0, 0], [0, h], ['#7BF0D6', '#26CDBF', SEA]);
    g.fillRect(0, 0, w, h);
    const s = w / 1240;
    const come = 1 - ease(t, 0, 1.6);
    const sway = Math.sin(t * 0.9);
    [['#0790A0', 26, -34, 1.6], ['#056F8B', 58, 0, 1], [DEEP, 128, 60, 0.6]].forEach(([color, dy, dx, slow], i) => {
      saved(g, () => {
        g.translate(come * w * 0.6 * (slow as number) + (dx as number) * s + sway * (i + 1) * 4, (dy as number) * s + come * h * 0.3);
        g.scale(s, s * (h / w) * 2.48);
        g.fillStyle = color as string;
        g.fill(new Path2D(CURL));
        if (i) return;
        g.strokeStyle = FOAM;
        g.lineWidth = 15;
        g.lineCap = 'round';
        g.stroke(new Path2D('M596 300C800 268 846 40 1010 6C1150 -24 1290 60 1310 190'));
      });
    });
    // Foam where the wave breaks
    const next = dice(33);
    for (let i = 0; i < 38; i++) {
      const [a, r] = [next() * TAU, h * (0.018 + next() * 0.05)];
      const far = Math.sqrt(next()) * h * 0.2;
      disc(g, w * 1.03 + Math.cos(a) * far + come * w * 0.6 + sway * 4, h * 0.52 + Math.sin(a) * far * 1.1, r, i % 4 ? FOAM : '#C5F3EE');
    }
    // Two plates ride down the wave
    const ride = ease(t, 0.7, 2.4);
    ([[0.73, 0.36, 0.145, -0.62], [0.55, 0.66, 0.1, -0.2]] as const).forEach(([x, y, r, lean], i) => saved(g, () => {
      g.translate(w * (x + (1 - ride) * 0.36), h * (y - (1 - ride) * 0.5) + Math.sin(t * 2 + i) * h * 0.012);
      g.rotate(lean + Math.sin(t * 1.6 + i * 2) * 0.05);
      plate(g, h * r);
    }));
    for (let i = 0; i < 13; i++) {
      const [x, start, r, pace] = [next(), next(), h * (0.02 + next() * 0.055), 0.05 + next() * 0.06];
      const up = (start + t * pace) % 1.2;
      saved(g, () => { g.globalAlpha = clamp(t * 2) * 0.9; bubble(g, w * x + Math.sin(t + i) * 8, h * (1.1 - up), r); });
    }
    saved(g, () => {
      g.globalAlpha = clamp((t - 0.4) * 3);
      g.translate(w * 0.335, h * 0.34);
      word(g, h * 0.25, '#FFFFFF', { t, high: 0.1, edge: DEEP });
    });
    saved(g, () => {
      g.globalAlpha = ease(t, 1.3, 1.9);
      g.font = inter(h * 0.082, 600);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = FOAM;
      g.fillText('Clean hands win', w * 0.3, h * 0.89);
    });
  },
};
