import { COLOURS, type Colour, type Sign } from '../../../shared/lastCard';
import { CARD_PX } from './faces';
import { GLAZE, SIGN_ICONS } from './glaze';
import { bowlLogo } from './sponsors/open';
import { grotesk, linear, radial, saved, type Pen } from './sponsors/pen';
import { waves } from './surfaces';

// The cards of Last Card: a glaze of one colour in an ivory frame, darker below like the wall of a bowl. Every colour also has
// its own shape, so nobody needs to tell the colours apart. A card is 'jade 7' or 'wild', and a wild card on the table also
// has the colour that was chosen, like 'wild jade'.

const PAPER = '#FBFCF6';
const DARK = '#191C14';

// Drawn around the middle, this wide
export function shape(g: Pen, colour: Colour, x: number, y: number, size: number, fill: string) {
  saved(g, () => { g.translate(x - size / 2, y - size / 2); g.scale(size / 24, size / 24); g.fillStyle = fill; g.fill(new Path2D(GLAZE[colour].shape)); });
}
function icon(g: Pen, sign: Sign, x: number, y: number, size: number, stroke: string, width = 3.1) {
  saved(g, () => {
    g.translate(x - size / 2, y - size / 2);
    g.scale(size / 24, size / 24);
    Object.assign(g, { strokeStyle: stroke, lineWidth: width, lineCap: 'round', lineJoin: 'round' });
    g.stroke(new Path2D(SIGN_ICONS[sign]));
  });
}

function sign(g: Pen, which: Sign, x: number, y: number, size: number, fill: string) {
  if (SIGN_ICONS[which]) { icon(g, which, x, y, size * 0.86, fill); return; }
  g.fillStyle = fill;
  g.font = grotesk(which === '+2' || which === '+4' ? size * 0.78 : size);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.letterSpacing = `${-size * 0.05}px`;
  g.fillText(which, x - size * 0.02, y + size * 0.04);
  g.letterSpacing = '0px';
}

const { w, h } = CARD_PX;
const FRAME = w * 0.052;
function frame(g: Pen, fill: string | CanvasGradient) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  g.beginPath();
  g.roundRect(FRAME, FRAME, w - FRAME * 2, h - FRAME * 2, w * 0.1);
  g.fillStyle = fill;
  g.fill();
}

function coloured(g: Pen, colour: Colour, which: Sign) {
  const { light, mid, dark } = GLAZE[colour];
  frame(g, radial(g, w * 0.36, h * 0.2, h * 0.9, [light, light, mid]));
  saved(g, () => {
    g.clip();
    // The wall of the bowl, with its painted waves
    const bowl = new Path2D(`M0 ${h * 0.56} C${w * 0.26} ${h * 0.66} ${w * 0.74} ${h * 0.66} ${w} ${h * 0.56} V${h} H0 Z`);
    g.fillStyle = linear(g, [0, h * 0.56], [0, h], [mid, dark]);
    g.fill(bowl);
    saved(g, () => { g.clip(bowl); g.translate(0, h * 0.55); waves(g, w, h * 0.5, w * 0.105, 'rgba(255,255,255,.1)', 0.09); });
    g.strokeStyle = 'rgba(255,255,255,.28)';
    g.lineWidth = w * 0.009;
    g.stroke(new Path2D(`M0 ${h * 0.56} C${w * 0.26} ${h * 0.66} ${w * 0.74} ${h * 0.66} ${w} ${h * 0.56}`));
  });
  const y = h * 0.5;
  const size = w * 0.76;
  sign(g, which, w / 2, y + w * 0.022, size, 'rgba(0,0,0,.24)');
  sign(g, which, w / 2, y, size, '#FFFFFF');
  // The corners tell the card in a full hand
  for (const turned of [false, true]) {
    saved(g, () => {
      if (turned) { g.translate(w, h); g.rotate(Math.PI); }
      sign(g, which, w * 0.175, h * 0.125, w * 0.2, '#FFFFFF');
      shape(g, colour, w * 0.175, h * 0.232, w * 0.125, '#FFFFFF');
    });
  }
}

// Four glazes on a dark card. When a colour has been chosen, the others go out.
function wild(g: Pen, which: Sign, chosen: Colour | null) {
  frame(g, DARK);
  const [wide, high, gap] = [w * 0.36, h * 0.325, w * 0.03];
  COLOURS.forEach((colour, i) => {
    const x = w / 2 + (i % 2 ? gap / 2 : -gap / 2 - wide);
    const y = h / 2 + (i > 1 ? gap / 2 : -gap / 2 - high);
    const { light, mid } = GLAZE[colour];
    saved(g, () => {
      g.globalAlpha = chosen && chosen !== colour ? 0.16 : 1;
      g.beginPath();
      g.roundRect(x, y, wide, high, w * 0.075);
      g.fillStyle = linear(g, [x, y], [x, y + high], [light, mid]);
      g.fill();
      shape(g, colour, x + wide / 2, y + high / 2, wide * 0.44, '#FFFFFF');
    });
  });
  if (which !== '+4') return;
  g.beginPath();
  g.arc(w / 2, h / 2, w * 0.235, 0, 7);
  g.fillStyle = DARK;
  g.fill();
  sign(g, '+4', w / 2, h / 2, w * 0.38, '#FFFFFF');
}

export function drawLastCard(g: Pen, card: string) {
  const [first, second] = card.split(' ') as [string, string | undefined];
  if (first === 'wild' || first === '+4') wild(g, first, (second as Colour | undefined) ?? null);
  else coloured(g, first as Colour, second as Sign);
}

export function drawLastCardBack(g: Pen) {
  frame(g, radial(g, w / 2, h * 0.42, h * 0.7, ['#2A2F20', DARK, '#10130B']));
  saved(g, () => { g.clip(); waves(g, w, h, w * 0.105, 'rgba(212,255,58,.075)', 0.08); });
  saved(g, () => { g.translate(w / 2, h / 2 + 6); bowlLogo(g, w * 0.56, '#F3F5EA', '#D4FF3A'); });
}
