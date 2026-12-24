import * as THREE from 'three';
import { TABLE } from '../../../shared/shuffleboard';

// The pictures of the table: maple strips with the lines and numbers laid into them, walnut, and the floor

type Pen = CanvasRenderingContext2D;
// How sharp the board is: pixels for one unit of the table
const PX = 192;
const INK = '#1B1D14';

// The grain is the same every time
let seed = 11;
const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };

function picture(w: number, h: number, draw: (g: Pen, w: number, h: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}

export function bowlMark(g: Pen, x: number, y: number, size: number, color: string) {
  g.save();
  g.translate(x, y);
  g.scale(size, size);
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(0, -8, 31, 7, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(-31, -6);
  g.bezierCurveTo(-30, 18, -14, 27, 0, 27);
  g.bezierCurveTo(14, 27, 30, 18, 31, -6);
  g.fill();
  g.restore();
}

export const walnut = () => {
  const texture = picture(256, 1024, (g, w, h) => {
    g.fillStyle = '#3A2114';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x0 = random() * w;
      g.beginPath();
      for (let y = -8; y <= h + 8; y += 16) g.lineTo(x0 + Math.sin(y / 150 + i) * 4, y);
      g.strokeStyle = random() > 0.4 ? `rgba(16,7,2,${0.1 + random() * 0.3})` : `rgba(150,92,52,${0.06 + random() * 0.14})`;
      g.lineWidth = 0.8 + random() * 2.4;
      g.stroke();
    }
  });
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
  texture.repeat.set(1, 3);
  return texture;
};

const STRIPS = 15;
function maple(g: Pen, w: number, h: number) {
  const each = w / STRIPS;
  for (let p = 0; p < STRIPS; p++) {
    for (let y = -random() * 900; y < h;) {
      const long = 900 + random() * 1700;
      const tone = random();
      g.fillStyle = `hsl(${34 + tone * 5} ${50 + tone * 12}% ${66 + (random() - 0.5) * 9}%)`;
      g.fillRect(p * each, y, each, long);
      g.save();
      g.beginPath();
      g.rect(p * each, y, each, long);
      g.clip();
      for (let i = 0; i < 16; i++) {
        const x0 = p * each + random() * each;
        const bow = (random() - 0.5) * 26;
        g.beginPath();
        g.moveTo(x0, y);
        g.quadraticCurveTo(x0 + bow, y + long / 2, x0 + (random() - 0.5) * 12, y + long);
        g.strokeStyle = `rgba(122,76,30,${0.05 + random() * 0.16})`;
        g.lineWidth = 0.7 + random() * 1.9;
        g.stroke();
      }
      g.restore();
      g.fillStyle = 'rgba(82,48,18,.35)';
      g.fillRect(p * each, y, each, 1.5);
      y += long;
    }
  }
  g.fillStyle = 'rgba(82,48,18,.4)';
  for (let p = 1; p < STRIPS; p++) g.fillRect(p * each - 0.7, 0, 1.4, h);
}

export const boardPicture = () => picture(768, TABLE.end * PX, (g, w, h) => {
  maple(g, w, h);
  const Y = (y: number) => h - y * PX;
  g.fillStyle = INK;
  const line = (y: number, thick: number) => g.fillRect(0, Y(y) - thick / 2, w, thick);
  for (const y of [TABLE.three, TABLE.two]) { line(y, 7); line(TABLE.end - y, 7); }
  for (const y of [TABLE.one, TABLE.foul]) line(y, 13);
  g.font = '700 165px "Space Grotesk"';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [n, y] of [['3', (TABLE.end + TABLE.three) / 2], ['2', (TABLE.three + TABLE.two) / 2], ['1', TABLE.two - 1.1]] as const) g.fillText(n, w / 2, Y(y) + 8);
  g.globalAlpha = 0.85;
  bowlMark(g, w / 2, Y(TABLE.end / 2) - 14, 3.4, INK);
  g.globalAlpha = 1;
  // Wax: fine grains all over the board
  for (let i = 0; i < 15000; i++) {
    g.fillStyle = random() < 0.6 ? 'rgba(255,248,226,.75)' : 'rgba(110,72,30,.34)';
    g.fillRect(random() * w, random() * h, 1.4 + random() * 1.4, 1.4 + random() * 1.4);
  }
  g.strokeStyle = 'rgba(60,32,10,.75)';
  g.lineWidth = 7;
  g.strokeRect(0, 0, w, h);
});

export const floorPicture = () => picture(512, 512, g => {
  const light = g.createRadialGradient(256, 256, 10, 256, 256, 250);
  light.addColorStop(0, '#2C2A1C');
  light.addColorStop(0.45, '#191A12');
  light.addColorStop(1, '#0B0D09');
  g.fillStyle = light;
  g.fillRect(0, 0, 512, 512);
});

// The cap of a weight: the colour of the side, a ring and the bowl
export const capPicture = (color: string) => picture(256, 256, g => {
  g.fillStyle = color;
  g.fillRect(0, 0, 256, 256);
  g.lineWidth = 7;
  g.strokeStyle = 'rgba(243,245,234,.9)';
  g.beginPath();
  g.arc(128, 128, 106, 0, 7);
  g.stroke();
  bowlMark(g, 128, 119, 1.9, '#F3F5EA');
});
