import { dice, ease, grotesk, inter, line, linear, paper, radial, ring, saved, TAU, type Pen, type Point } from './pen';
import type { Sponsor } from './types';

// Glue & Sons mend porcelain with gold, the way broken bowls are mended in Japan
const [WINE, DEEP, CREAM, BLUE] = ['#8E1624', '#33060D', '#FFF3DC', '#1C3FA8'];
const gold = (g: Pen, r: number) => linear(g, [-r, -r], [r, r], ['#FFF0B0', '#E2A52C', '#FFE58A', '#B87613', '#FFDF7A']);

// A crack from one point to another
function crack([x0, y0]: Point, [x1, y1]: Point, steps: number, wild: number, seed: number): Point[] {
  const next = dice(seed);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const k = i / steps;
    const off = i === 0 || i === steps ? 0 : (next() - 0.5) * 2 * wild;
    return [x0 + (x1 - x0) * k - (y1 - y0) * off, y0 + (y1 - y0) * k + (x1 - x0) * off] as const;
  });
}

// The name is broken in two places and mended, too
function word(g: Pen, size: number, color: string, apart = 0) {
  g.font = grotesk(size);
  const text = 'Glue & Sons';
  const w = g.measureText(text).width;
  const h = size * 1.3;
  const seams = [crack([-w * 0.1, -h * 0.6], [-w * 0.24, h * 0.6], 6, 0.1, 71), crack([w * 0.36, -h * 0.6], [w * 0.2, h * 0.6], 6, 0.1, 18)];
  // From one break to the next; the ends of the word are far outside
  const cuts = [[[-w, -h], [-w, h]] as const, ...seams, [[w, -h], [w, h]] as const];
  paper(g, `glue${size > 40 ? 'Big' : 'Small'}`, w + size, h + size * 0.4, p => {
    p.font = grotesk(size);
    p.textAlign = 'center';
    p.textBaseline = 'middle';
    p.fillStyle = color;
    for (let i = 0; i < 3; i++) {
      saved(p, () => {
        p.beginPath();
        for (const [x, y] of [...cuts[i]!, ...[...cuts[i + 1]!].reverse()]) p.lineTo(x, y);
        p.clip();
        p.translate((i - 1) * size * apart, (i % 2 ? 1 : -1) * size * (0.025 + apart));
        p.fillText(text, 0, 0);
      });
    }
    p.globalCompositeOperation = 'source-atop';
    p.lineJoin = 'round';
    for (const seam of seams) {
      line(p, seam, '#8A5A10', size * 0.11);
      p.strokeStyle = gold(p, w / 3);
      p.lineWidth = size * 0.075;
      p.stroke();
    }
  });
  return w;
}

const ANGLES = [0.35, 2.35, 4.3];
const HEART: Point = [16, -20];

export const glue: Sponsor = {
  id: 'glue', name: 'Glue & Sons', line: 'We mend every chip', back: DEEP,
  logo(g, size, color) {
    g.font = grotesk(size);
    const w = g.measureText('Glue & Sons').width;
    const r = size * 0.62;
    const all = r * 2 + size * 0.34 + w;
    saved(g, () => { g.translate(-all / 2 + r, 0); chip(g, r, 1, 9); });
    saved(g, () => { g.translate(all / 2 - w / 2, 0); word(g, size, color); });
    return all;
  },
  scene(g, w, h, t) {
    g.fillStyle = radial(g, w * 0.76, h * 0.48, w * 0.8, ['#C22436', WINE, DEEP]);
    g.fillRect(0, 0, w, h);
    const x = w * 0.775;
    const y = h * 0.5;
    const r = h * 0.4;
    // Golden cracks run from the chip over the whole board
    g.lineJoin = 'round';
    const spread = ease(t, 0.9, 2);
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7 + 0.2;
      const far: Point = [x + Math.cos(a) * w * 0.86 * spread, y + Math.sin(a) * h * 1.2 * spread];
      line(g, crack([x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9], far, 13, 0.05, 40 + i), `rgba(255,205,100,${i % 2 ? 0.2 : 0.38})`, i % 2 ? 1.6 : 3);
    }
    saved(g, () => {
      g.translate(x, y);
      g.shadowColor = 'rgba(20,0,4,.6)';
      g.shadowBlur = 30;
      g.shadowOffsetY = 14;
      chip(g, r, ease(t, 0.15, 0.95), t);
    });
    saved(g, () => {
      g.translate(w * 0.315, h * 0.41);
      word(g, h * 0.245, CREAM, (1 - ease(t, 0.15, 0.95)) * 0.3);
    });
    saved(g, () => {
      g.globalAlpha = ease(t, 0.8, 1.4);
      g.font = inter(h * 0.078, 500);
      g.textAlign = 'center';
      g.fillStyle = '#FFD98C';
      g.fillText('We mend every chip', w * 0.315, h * 0.68);
    });
  },
};

// A porcelain chip in three pieces. whole: how near each other they are; then the gold runs into the seams.
function chip(g: Pen, r: number, whole: number, t: number) {
  const k = r / 200;
  const seams = ANGLES.map((a, i) => crack([HEART[0] * k, HEART[1] * k], [Math.cos(a) * r, Math.sin(a) * r], 7, 0.09, 13 + i * 5));
  ANGLES.forEach((from, i) => {
    const to = i < 2 ? ANGLES[i + 1]! : ANGLES[0]! + TAU;
    const middle = (from + to) / 2;
    const away = (1 - whole) * r * 0.42;
    saved(g, () => {
      g.translate(Math.cos(middle) * away, Math.sin(middle) * away);
      g.rotate((1 - whole) * (i - 1.2) * 0.5);
      const edge = new Path2D();
      for (const [x, y] of seams[i]!) edge.lineTo(x, y);
      edge.arc(0, 0, r, from, to);
      for (const [x, y] of [...seams[(i + 1) % 3]!].reverse()) edge.lineTo(x, y);
      edge.closePath();
      // The shadow belongs to the piece, and not to what is painted on it
      g.fillStyle = CREAM;
      g.fill(edge);
      g.shadowColor = 'transparent';
      g.clip(edge);
      glaze(g, r);
    });
  });
  if (whole < 1) return;
  g.shadowColor = 'transparent';
  g.lineCap = g.lineJoin = 'round';
  for (const seam of seams) {
    line(g, seam, '#7C4E0B', r * 0.062);
    line(g, seam, '#E2A52C', r * 0.044);
    g.strokeStyle = gold(g, r);
    g.lineWidth = r * 0.03;
    g.stroke();
  }
  // The gold gleams when it sets
  const gleam = t - 0.95;
  if (gleam > 0 && gleam < 0.8) ring(g, 0, 0, r * (1 + gleam * 0.5), `rgba(255,224,130,${0.8 - gleam})`, r * 0.05);
}

function glaze(g: Pen, r: number) {
  g.fillStyle = radial(g, -r * 0.3, -r * 0.4, r * 1.7, ['#FFFFFF', '#F6EBD6', '#C9B08C']);
  g.fillRect(-r, -r, r * 2, r * 2);
  g.fillStyle = BLUE;
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    g.beginPath();
    g.arc(0, 0, r, a, a + 0.36);
    g.arc(0, 0, r * 0.79, a + 0.36, a, true);
    g.fill();
  }
  ring(g, 0, 0, r * 0.72, BLUE, r * 0.022);
  ring(g, 0, 0, r * 0.66, BLUE, r * 0.011);
  // Leaves around the letters
  for (let i = 0; i < 14; i++) {
    saved(g, () => {
      g.rotate((i * TAU) / 14);
      g.beginPath();
      g.ellipse(0, -r * 0.55, r * 0.028, r * 0.08, 0.5, 0, TAU);
      g.fill();
    });
  }
  g.font = grotesk(r * 0.4);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('G&S', 0, r * 0.03);
}
