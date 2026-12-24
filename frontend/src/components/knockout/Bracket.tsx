import { useState, type CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { isMatch, matchesOf, otherSide, playersOf } from '../../../../shared/knockout';
import Avatar from '../Avatar';
import Icon from '../Icon';
import { colorOf } from '../../constants/players';
import { useElementSize } from '../../hooks/useElementSize';
import { bracketLayout, type BracketLayout } from './bracketLayout';
import { playerIn, type CupRoomInfo } from './types';

// The time that the server gives for each name in the draw (games/knockout/clock.ts)
const DRAW_EACH_S = 0.45;

// How a player got to a place: rolled down from the match below it in the tree, or was drawn from the bowl
type Arrival = { from: number } | { drawn: number } | null;

function moves(layout: BracketLayout, place: number, arrival: Arrival) {
  const to = layout.spots[place]!;
  if (arrival === null) return { initial: false as const, animate: { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 } };
  if ('drawn' in arrival) {
    return {
      initial: { x: layout.bowl.x + layout.bowl.w / 2 - to.x, y: layout.bowl.y - to.y, scale: 0.4, rotate: -160, opacity: 0 },
      animate: { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 },
      transition: { type: 'spring' as const, stiffness: 130, damping: 17, delay: 0.3 + arrival.drawn * DRAW_EACH_S },
    };
  }
  const from = layout.spots[arrival.from]!;
  const x = from.x - to.x, y = from.y - to.y;
  // Into the bowl in a leap, and to the other places along the channel: down, across and down
  const path = place === 1
    ? { x: [x, x * 0.55, 0, 0], y: [y, y - layout.winner * 0.8, -layout.winner * 0.25, 0], rotate: [0, x > 0 ? -150 : 150, x > 0 ? -360 : 360, x > 0 ? -360 : 360] }
    : { x: [x, x, 0, 0], y: [y, y * 0.42, y * 0.42, 0], rotate: [0, 0, x > 0 ? -360 : 360, x > 0 ? -360 : 360] };
  return { initial: { x, y, scale: 0.8, opacity: 1, rotate: 0 }, animate: { ...path, scale: 1, opacity: 1 }, transition: { duration: 1.15, delay: 0.25, ease: 'easeInOut' as const, times: [0, 0.35, 0.72, 1] } };
}

// The bracket of the cup: channels that lead to the bowl. rolling = the winner of the latest match rolls to the next place now
export default function Bracket({ room, myId, rolling = false }: { room: CupRoomInfo; myId: number | undefined; rolling?: boolean }) {
  const { cup, phase } = room;
  const { bracket, results, match } = cup;
  const { ref, w, h } = useElementSize<HTMLDivElement>();
  const layout = bracketLayout(w, h, bracket);
  // The way to a place is shown once. When the phone is turned, everybody is there already.
  const size = w > 0 ? `${w}x${h}` : null;
  const [firstSize, setFirstSize] = useState(size);
  if (firstSize === null && size !== null) setFirstSize(size);
  const turned = firstSize !== null && firstSize !== size;
  const latest = rolling ? matchesOf(bracket).filter(m => results[m]).at(-1) : undefined;
  const drawn = phase === 'draw' ? bracket.map((_, place) => place).filter(place => bracket[place] !== null).reverse() : [];
  const now = phase === 'break' || phase === 'pick' || phase === 'shown' ? match : null;
  const winnerFrom = (place: number) => (playersOf(bracket, place)[0] === bracket[place] ? place * 2 : place * 2 + 1);
  const arrivalOf = (place: number): Arrival => {
    if (turned) return null;
    if (phase === 'draw') return { drawn: drawn.indexOf(place) };
    return place === latest ? { from: winnerFrom(place) } : null;
  };
  const lostIn = (place: number) => { const m = place >> 1; return m >= 1 && !!results[m] && bracket[m] !== bracket[place]; };
  const nameOf = (id: number) => (id === myId ? 'You' : playerIn(room, id).username);

  const token = (place: number, size: number) => {
    const id = bracket[place];
    if (id === null || id === undefined) return null;
    const { x, y } = layout.spots[place]!;
    return (
      <motion.span key={`${place}-${id}`} className={`ko-token ${lostIn(place) ? 'lost' : ''}`} style={{ left: x - size / 2, top: y - size / 2 }} {...moves(layout, place, arrivalOf(place))}>
        <Avatar player={playerIn(room, id)} size={size} />
      </motion.span>
    );
  };
  const score = (m: number, side: 0 | 1) => (results[m]?.by === 'win' ? results[m].score[side] : null);

  return (
    <div className={`ko-bracket ${layout.narrow ? 'narrow' : ''}`} ref={ref} style={{ '--ks': layout.scale, '--edge': `${layout.edge}px` } as CSSProperties} aria-hidden="true">
      {w > 0 && (
        <>
          <svg className="ko-channels" width={w} height={h}>
            {Object.entries(layout.channels).map(([key, path]) => {
              const place = Number(key);
              // A player who went straight to the next round did not come along a channel
              if (!isMatch(bracket, place)) return null;
              return (
                <g key={place}>
                  <path className="ko-channel" d={path} />
                  {results[place] && (
                    <motion.path
                      className="ko-run" d={path} stroke={colorOf(playerIn(room, bracket[place]!))}
                      initial={place === latest ? { pathLength: 0 } : false} animate={{ pathLength: 1 }} transition={{ duration: 0.8, delay: 0.35, ease: 'easeInOut' }}
                    />
                  )}
                </g>
              );
            })}
          </svg>

          {Object.entries(layout.plates).map(([key, box]) => {
            const m = Number(key);
            if (!isMatch(bracket, m)) return null;
            return (
              <div key={m} className={`ko-plate ${m >= 4 ? 'rows' : 'wide'} ${m === now ? 'now' : ''}`} style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
                {([0, 1] as const).map(side => {
                  const place = m * 2 + side;
                  const id = bracket[place] ?? null;
                  return (
                    <span key={side} className={`ko-side ${id === null ? 'open' : ''} ${lostIn(place) ? 'lost' : ''} ${id === myId ? 'me' : ''}`}>
                      <i style={{ width: m >= 4 ? layout.small : layout.medium, height: m >= 4 ? layout.small : layout.medium }} />
                      <motion.b initial={phase === 'draw' ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ delay: 0.7 + drawn.indexOf(place) * DRAW_EACH_S }}>{id === null ? '' : nameOf(id)}</motion.b>
                      {score(m, side) !== null && !(layout.narrow && m >= 4) && <em>{score(m, side)}</em>}
                    </span>
                  );
                })}
              </div>
            );
          })}

          {layout.plates[4] && Array.from({ length: 8 }, (_, i) => token(8 + i, layout.small))}
          {[4, 5, 6, 7].map(place => token(place, layout.medium))}
          {[2, 3].map(place => token(place, layout.large))}
          {token(1, layout.winner)}
          {bracket[1] !== null && bracket[1] !== undefined && (
            <motion.span className="ko-crown" style={{ left: layout.spots[1]!.x, top: layout.spots[1]!.y - layout.winner / 2 }} initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: rolling ? 1.5 : 0, type: 'spring', stiffness: 300, damping: 14 }}>
              <Icon name="crown" size={layout.winner * 0.42} />
            </motion.span>
          )}

          <div className={`ko-bowl ${now === 1 ? 'now' : ''}`} style={{ left: layout.bowl.x, top: layout.bowl.y, width: layout.bowl.w, height: layout.bowl.h }}>
            <svg viewBox="0 0 200 108"><rect x="66" y="92" width="68" height="16" rx="8" /><path d="M6 0h188a6 6 0 0 1 6 6.5C196 60 154 96 100 96S4 60 0 6.5A6 6 0 0 1 6 0Z" /></svg>
            {([0, 1] as const).map(side => {
              const id = bracket[2 + side] ?? null;
              return (
                <span key={side} className={`${lostIn(2 + side) ? 'lost' : ''} ${side ? 'right' : ''}`}>
                  <b>{id === null ? '' : nameOf(id)}</b>
                  {score(1, side) !== null && <em>{score(1, side)}</em>}
                </span>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// The same for a screen reader: the matches in words
export function BracketInWords({ room, myId }: { room: CupRoomInfo; myId: number | undefined }) {
  const { bracket, results } = room.cup;
  const nameOf = (id: number | null) => (id === null ? 'the winner of an earlier match' : id === myId ? 'you' : playerIn(room, id).username);
  return (
    <ol className="sr-only" aria-label="Bracket">
      {matchesOf(bracket).map(m => {
        const [a, b] = playersOf(bracket, m);
        const result = results[m];
        if (!result) return <li key={m}>{nameOf(a)} against {nameOf(b)}</li>;
        const side = bracket[m] === a ? 0 : 1;
        return <li key={m}>{nameOf(bracket[m]!)} beat {nameOf(side === 0 ? b : a)}{result.by === 'win' ? ` ${result.score[side]}–${result.score[otherSide(side)]}` : ''}</li>;
      })}
    </ol>
  );
}
