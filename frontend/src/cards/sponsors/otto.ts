import { clamp, disc, ease, four, grotesk, inter, linear, ring, saved, type Pen } from './pen';
import type { Sponsor } from './types';

// Otto's Wax: a tin that slides over the whole board and leaves the stripes of an old surf shop behind it
const [BROWN, CREAM] = ['#48190A', '#FFEBC4'];
const STRIPES = ['#C8321E', '#EE6A1F', '#F8A21D', '#FFCB45', '#7B2E12'];

function word(g: Pen, size: number, color: string, shade?: string) {
  g.font = grotesk(size);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  saved(g, () => {
    g.transform(1.06, 0, -0.22, 1, 0, 0);
    if (shade) {
      g.fillStyle = shade;
      for (let i = 9; i > 0; i--) g.fillText('Otto’s Wax', -i * size * 0.011, i * size * 0.012);
    }
    g.fillStyle = color;
    g.fillText('Otto’s Wax', 0, 0);
  });
  return g.measureText('Otto’s Wax').width * 1.06;
}

function tin(g: Pen, r: number, small = false) {
  const flat = 0.4;
  const deep = r * 0.42;
  g.fillStyle = linear(g, [-r, 0], [r, 0], ['#7E3A10', '#F2A53A', '#FFE3A0', '#D9821F', '#6B2C0B']);
  g.beginPath();
  g.ellipse(0, deep, r, r * flat, 0, 0, Math.PI);
  g.lineTo(-r, 0);
  g.ellipse(0, 0, r, r * flat, 0, Math.PI, 0);
  g.lineTo(r, deep);
  g.fill();
  if (!small) {
    g.strokeStyle = 'rgba(72,25,10,.55)';
    g.lineWidth = r * 0.025;
    g.beginPath();
    g.ellipse(0, deep * 0.36, r, r * flat, 0, 0.02, Math.PI - 0.02);
    g.stroke();
  }
  disc(g, 0, 0, r, '#FFD98A', r * flat);
  disc(g, 0, 0, r * 0.93, linear(g, [-r, -r * 0.3], [r, r * 0.3], ['#C8321E', '#EE6A1F']), r * flat * 0.92);
  ring(g, 0, 0, r * 0.82, CREAM, r * 0.03, r * flat * 0.8);
  saved(g, () => {
    g.scale(1, flat);
    if (small) disc(g, 0, 0, r * 0.4, CREAM);
    else {
      word(g, r * 0.29, CREAM);
      g.font = inter(r * 0.17, 600);
      g.fillText('for tables', 0, r * 0.36);
    }
  });
}

export const otto: Sponsor = {
  id: 'otto', name: 'Otto’s Wax', line: 'Everything slides', back: STRIPES[0]!,
  logo(g, size, color) {
    g.font = grotesk(size);
    const w = g.measureText('Otto’s Wax').width * 1.06;
    const r = size * 0.62;
    const all = r * 2 + size * 0.4 + w;
    saved(g, () => { g.translate(-all / 2 + r, -size * 0.1); tin(g, r, true); });
    saved(g, () => { g.translate(all / 2 - w / 2, 0); word(g, size, color); });
    return all;
  },
  scene(g, w, h, t) {
    g.fillStyle = CREAM;
    g.fillRect(0, 0, w, h);
    // The sun behind everything
    const up = ease(t, 0, 1.6);
    const sunY = h * (0.86 - 0.3 * up);
    ['#FFE0A0', '#FFD27A', '#FFBF4D', '#FBA52A'].forEach((c, i) => disc(g, w * 0.76, sunY, h * (0.8 - i * 0.14), c));
    const at = w * (-0.2 + 0.95 * ease(t, 0.1, 1.7));
    const y = h * 0.72;
    const r = h * 0.33;
    const each = h * 0.057;
    STRIPES.forEach((c, i) => {
      g.fillStyle = c;
      g.fillRect(0, y - each * 0.9 + i * each, Math.max(0, at), each + 1);
    });
    disc(g, at + 4, y + r * 0.5, r * 1.04, 'rgba(72,25,10,.35)', r * 0.42);
    saved(g, () => { g.translate(at, y - r * 0.1); g.rotate((1 - ease(t, 0.1, 1.7)) * -0.05); tin(g, r); });
    // A shine goes over the wax now and then
    const shine = (t - 1.7) % 4;
    if (shine > 0 && shine < 0.7) four(g, at + r * 0.62, y - r * 0.32, h * 0.12 * Math.sin((shine / 0.7) * Math.PI), '#FFFFFF');
    saved(g, () => {
      g.globalAlpha = clamp((t - 0.35) * 3);
      g.translate(w * 0.36 - (1 - ease(t, 0.35, 1.3)) * w * 0.3, h * 0.29);
      word(g, h * 0.31, BROWN, '#F39A24');
    });
    saved(g, () => {
      g.globalAlpha = ease(t, 1.1, 1.7);
      g.font = inter(h * 0.082, 600);
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillStyle = STRIPES[0]!;
      g.fillText('Everything slides', w * 0.065, h * 0.52);
    });
  },
};
