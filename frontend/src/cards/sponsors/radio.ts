import { clamp, dice, ease, grotesk, inter, linear, radial, saved, type Pen } from './pen';
import type { Sponsor } from './types';

// Big Spoon Radio: a neon sign on a night street, with a microphone that is a spoon
const [NIGHT, PINK, CYAN, AMBER] = ['#150826', '#FF4FB4', '#4FE3FF', '#FFB13D'];

// A glass tube with light in it
function tube(g: Pen, color: string, width: number, on: number, draw: () => void) {
  saved(g, () => {
    g.lineCap = g.lineJoin = 'round';
    g.globalAlpha = 0.25 + on * 0.75;
    g.strokeStyle = color;
    g.shadowColor = color;
    g.shadowBlur = width * 5 * on;
    g.lineWidth = width;
    draw();
    draw();
    g.shadowBlur = 0;
    g.strokeStyle = on > 0.5 ? '#FFFFFF' : color;
    g.lineWidth = width * 0.36;
    draw();
  });
}

const SPOON = 'M0 -1C.34 -1 .5 -.68 .5 -.38C.5 -.02 .28 .2 0 .2C-.28 .2 -.5 -.02 -.5 -.38C-.5 -.68 -.34 -1 0 -1Z';
const HANDLE = 'M0 .2V1';
const HOLES = 'M-.24 -.56H.24M-.3 -.34H.3M-.22 -.12H.22';

function spoon(g: Pen, r: number, stroke: (path: Path2D) => void) {
  g.scale(r, r);
  for (const d of [SPOON, HANDLE, HOLES]) stroke(new Path2D(d));
}

export const radio: Sponsor = {
  id: 'radio', name: 'Big Spoon Radio', line: 'All soup, no news', back: NIGHT,
  logo(g, size, color) {
    g.font = grotesk(size, 600);
    const w = g.measureText('Big Spoon Radio').width;
    const r = size * 0.72;
    const all = r * 1.1 + size * 0.36 + w;
    saved(g, () => {
      g.translate(-all / 2 + r * 0.55, 0);
      g.rotate(0.3);
      g.strokeStyle = color;
      g.lineCap = 'round';
      g.lineWidth = 0.17;
      spoon(g, r, path => g.stroke(path));
    });
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText('Big Spoon Radio', all / 2 - w / 2, 0);
    return all;
  },
  scene(g, w, h, t) {
    g.fillStyle = NIGHT;
    g.fillRect(0, 0, w, h);
    // A wall of bricks that the sign lights up
    const lit = t < 0.5 ? 0 : t < 0.62 ? 1 : t < 0.78 ? 0.15 : t < 0.86 ? 1 : t < 1 ? 0.3 : 1;
    const next = dice(3);
    const [bw, bh] = [h * 0.17, h * 0.068];
    for (let row = 0; row * bh < h; row++) {
      for (let x = row % 2 ? -bw / 2 : 0; x < w; x += bw) {
        g.fillStyle = `rgba(${90 + next() * 30},${36 + next() * 18},${110 + next() * 30},.42)`;
        g.fillRect(x + 2, row * bh + 2, bw - 4, bh - 4);
      }
    }
    g.fillStyle = radial(g, w * 0.42, h * 0.38, w * 0.5, [`rgba(255,79,180,${0.42 * lit})`, 'rgba(255,79,180,0)']);
    g.fillRect(0, 0, w, h);
    g.fillStyle = radial(g, w * 0.85, h * 0.42, w * 0.32, [`rgba(79,227,255,${0.4 * lit})`, 'rgba(79,227,255,0)']);
    g.fillRect(0, 0, w, h);
    // The music, as bars along the bottom
    const bars = 46;
    const each = w / bars;
    for (let i = 0; i < bars; i++) {
      const beat = Math.abs(Math.sin(t * 2.4 + i * 0.55) * 0.55 + Math.sin(t * 3.7 + i * 1.3) * 0.3 + Math.sin(i * 7.7) * 0.18);
      const high = h * (0.04 + 0.22 * beat) * ease(t, 0.8, 1.6);
      g.fillStyle = linear(g, [0, h], [0, h * 0.74], [PINK, AMBER]);
      for (let y = 0; y < high; y += h * 0.026) g.fillRect(i * each + each * 0.14, h - y - h * 0.024, each * 0.72, h * 0.018);
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    saved(g, () => {
      g.font = grotesk(h * 0.27);
      g.letterSpacing = `${h * 0.012}px`;
      tube(g, PINK, h * 0.0165, lit, () => g.strokeText('Big Spoon', w * 0.38, h * 0.27));
    });
    const second = t < 0.95 ? 0 : t < 1.05 ? 1 : t < 1.15 ? 0.2 : 1;
    saved(g, () => {
      g.font = grotesk(h * 0.17, 500);
      g.letterSpacing = `${h * 0.1}px`;
      tube(g, AMBER, h * 0.0125, second, () => g.strokeText('Radio', w * 0.255, h * 0.53));
    });
    saved(g, () => {
      g.globalAlpha = ease(t, 1.3, 1.9);
      g.font = inter(h * 0.078, 500);
      g.fillStyle = '#FFE3F4';
      g.fillText('All soup, no news', w * 0.575, h * 0.535);
    });
    // The spoon sends waves
    saved(g, () => {
      g.translate(w * 0.86, h * 0.44);
      g.rotate(0.16);
      tube(g, CYAN, h * 0.017 / (h * 0.32), lit, () => saved(g, () => spoon(g, h * 0.32, path => g.stroke(path))));
      for (let i = 0; i < 3; i++) {
        const k = clamp(((t - 1.2) * 0.9 + i / 3) % 1);
        if (t < 1.2) continue;
        g.strokeStyle = `rgba(79,227,255,${(1 - k) * 0.85})`;
        g.lineCap = 'round';
        g.lineWidth = h * 0.012;
        for (const side of [0, Math.PI]) {
          g.beginPath();
          g.arc(0, -h * 0.12, h * (0.24 + k * 0.16), side - 0.55, side + 0.55);
          g.stroke();
        }
      }
    });
  },
};
