import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import Icon, { type IconName } from '../Icon';
import type { FlagQuestion } from './types';
import { useQuestionProgress } from './useQuestionProgress';

// The flag and its difficulties: reveal = a pixelated flag sharpens, piece = tiles open up around the flag,
// mirror = mirror image. The pixels and tiles are finished when 80 % of the time has passed. When the player
// has answered or the time runs out, the flag returns to normal with an animation.
const EFFECT_BADGE: Record<Exclude<FlagQuestion['display'], 'normal'>, { icon: IconName; label: string }> = {
  reveal: { icon: 'pixels', label: 'Pikselöity' },
  piece: { icon: 'tiles', label: 'Laatat' },
  mirror: { icon: 'mirror', label: 'Peilikuva' },
};
const MIRRORS = ['scaleX(-1)', 'scaleY(-1)', 'rotate(180deg)'];
const PIXEL_STEPS = [4, 6, 8, 11, 15, 20, 28, 40];
const TILE_COLS = 5;
const TILE_ROWS = 4;
const TILES_OPEN_AT_START = 2;

// A repeatable shuffle seeded by the number of the question: the tiles open in the same order for every
// player
function tileOrder(seed: number): number[] {
  const order = Array.from({ length: TILE_COLS * TILE_ROWS }, (_, i) => i);
  let x = (seed + 1) * 2654435761 % 4294967296;
  for (let i = order.length - 1; i > 0; i--) {
    x = (x * 1664525 + 1013904223) % 4294967296;
    const j = x % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

export default function FlagImage({ src, question, done }: { src: string; question: FlagQuestion; done: boolean }) {
  const img = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tiles = useRef<HTMLDivElement>(null);
  const lastStep = useRef(-1);
  const [order] = useState(() => tileOrder(question.index));
  const display = question.display;
  const active = !done && display !== 'normal';

  useQuestionProgress(question, done, (p) => {
    const t = Math.min(1, p / 0.8);
    const ease = 1 - (1 - t) * (1 - t);
    if (display === 'reveal' && !done && img.current && canvas.current) {
      // The flag is drawn on a small canvas, which CSS stretches with sharp pixels (image-rendering:
      // pixelated)
      const step = Math.min(PIXEL_STEPS.length - 1, Math.floor(ease * PIXEL_STEPS.length));
      if (step !== lastStep.current && img.current.complete) {
        const cols = PIXEL_STEPS[step]!;
        const c = canvas.current;
        c.width = cols;
        c.height = Math.round(cols * 0.75);
        try {
          c.getContext('2d')?.drawImage(img.current, 0, 0, c.width, c.height);
          lastStep.current = step;
        } catch {
          // The browser cannot draw an SVG on a canvas: blur as a fallback
          c.style.display = 'none';
          img.current.style.visibility = 'visible';
          img.current.style.filter = `blur(${(24 * (1 - ease)).toFixed(1)}px)`;
        }
      }
    }
    if (display === 'piece' && !done && tiles.current) {
      const open = TILES_OPEN_AT_START + Math.floor(ease * (order.length - TILES_OPEN_AT_START));
      const children = tiles.current.children;
      order.forEach((tile, i) => children[tile]?.classList.toggle('open', i < open));
    }
  });

  // When the question ends, the effects fade out softly (the "aha" moment)
  useEffect(() => {
    if (!done || !img.current) return;
    img.current.style.filter = '';
  }, [done]);

  const mirror = MIRRORS[question.index % MIRRORS.length];
  return (
    <motion.div
      className={`flag-frame effect-${display} ${active ? 'effect-on' : 'effect-off'}`}
      initial={{ opacity: 0, y: -26, rotate: -2.5 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 22 }}
    >
      <img
        ref={img}
        src={src}
        alt="Lippu"
        draggable={false}
        style={display === 'mirror' ? { transform: active ? mirror : 'none' } : undefined}
        onLoad={() => { lastStep.current = -1; }}
      />
      {display === 'reveal' && <canvas ref={canvas} className="flag-pixels" aria-hidden="true" />}
      {display === 'piece' && (
        <div ref={tiles} className="flag-tiles" aria-hidden="true">
          {order.map(i => <span key={i} />)}
        </div>
      )}
      {display !== 'normal' && <span className="flag-effect-badge"><Icon name={EFFECT_BADGE[display].icon} size={15} />{EFFECT_BADGE[display].label}</span>}
    </motion.div>
  );
}
