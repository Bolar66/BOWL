// Drawing tools for the advertisements of the arena

export type Pen = CanvasRenderingContext2D;
export type Point = readonly [number, number];
export const TAU = Math.PI * 2;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
// From 0 to 1 between two moments, with a soft end
export const ease = (t: number, from: number, to: number) => 1 - (1 - clamp((t - from) / (to - from))) ** 3;
// The same, but it goes a little too far and comes back
export function spring(t: number, from: number, to: number) {
  const k = clamp((t - from) / (to - from));
  return k === 1 ? 1 : 1 - Math.cos(k * 7.5) * Math.exp(-k * 5);
}
// The same row of numbers every time
export function dice(seed: number) {
  let s = seed;
  return () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
}

export const grotesk = (size: number, weight = 700) => `${weight} ${size}px "Space Grotesk", system-ui, sans-serif`;
export const inter = (size: number, weight = 600) => `${weight} ${size}px Inter, system-ui, sans-serif`;

export function saved(g: Pen, draw: () => void) {
  g.save();
  draw();
  g.restore();
}

export function linear(g: Pen, [x0, y0]: Point, [x1, y1]: Point, colors: readonly string[]) {
  const f = g.createLinearGradient(x0, y0, x1, y1);
  colors.forEach((c, i) => f.addColorStop(i / (colors.length - 1), c));
  return f;
}
export function radial(g: Pen, x: number, y: number, r: number, colors: readonly string[]) {
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  colors.forEach((c, i) => f.addColorStop(i / (colors.length - 1), c));
  return f;
}

export function disc(g: Pen, x: number, y: number, rx: number, fill: string | CanvasGradient, ry = rx) {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fill();
}
export function ring(g: Pen, x: number, y: number, rx: number, stroke: string, width: number, ry = rx) {
  g.strokeStyle = stroke;
  g.lineWidth = width;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.stroke();
}
export function line(g: Pen, points: readonly Point[], stroke: string, width: number) {
  g.strokeStyle = stroke;
  g.lineWidth = width;
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
}

// Something drawn on a paper of its own and laid on the picture, so that a part of it can be coloured without touching what
// is already there
const papers = new Map<string, HTMLCanvasElement>();
export function paper(g: Pen, name: string, w: number, h: number, draw: (p: Pen) => void) {
  let canvas = papers.get(name);
  if (!canvas) papers.set(name, canvas = document.createElement('canvas'));
  canvas.width = Math.ceil(w);
  canvas.height = Math.ceil(h);
  const p = canvas.getContext('2d')!;
  p.translate(w / 2, h / 2);
  draw(p);
  g.drawImage(canvas, -w / 2, -h / 2);
}

export function four(g: Pen, x: number, y: number, r: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    const d = i % 2 ? r * 0.2 : r;
    g.lineTo(x + Math.sin(a) * d, y - Math.cos(a) * d);
  }
  g.fill();
}
