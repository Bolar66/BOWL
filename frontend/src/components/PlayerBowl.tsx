import type { CSSProperties } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Avatar, { type AvatarData } from './Avatar';
import ChatBubble, { type BubbleData } from './ChatBubble';
import Icon from './Icon';
import './PlayerBowl.css';

interface PlayerBowlProps {
  players: (AvatarData & { away?: boolean })[];
  capacity: number;
  hostId: number | undefined;
  myUserId: number | undefined;
  bubbles: Record<number, BubbleData>;
  // Full games won in this room, keyed by player id
  matchWins?: Record<number, number>;
  // The free places are shown one by one (a room for a few players)
  showFree?: boolean;
  onAddBot?: () => void;
  onRemoveBot?: (userId: number) => void;
}

// The bowl seen at an angle: the menus show it from the side, and the game table from above. The numbers are
// in the units of the drawing (600 wide).
const WIDTH = 600, HEIGHT = 226;
const RIM = { x: 300, y: 46, outer: { rx: 298, ry: 44 }, inner: { rx: 278, ry: 33 } };
const { x: CX, y: CY, outer, inner } = RIM;
// The side of the bowl from the left end of the rim, round the foot, to the right end
const SIDE = `C 8 128 116 196 226 202 H 374 C 484 196 592 128 ${CX + outer.rx} ${CY}`;
const PATHS = {
  // The rim behind the players. It reaches a little under the front half, so that no line shows between them.
  back: `M ${CX - outer.rx} ${CY} A ${outer.rx} ${outer.ry} 0 0 1 ${CX + outer.rx} ${CY} v 2 H ${CX + inner.rx} v -2 A ${inner.rx} ${inner.ry} 0 0 0 ${CX - inner.rx} ${CY} v 2 H ${CX - outer.rx} Z`,
  // The rim in front of them
  front: `M ${CX - outer.rx} ${CY} A ${outer.rx} ${outer.ry} 0 0 0 ${CX + outer.rx} ${CY} H ${CX + inner.rx} A ${inner.rx} ${inner.ry} 0 0 1 ${CX - inner.rx} ${CY} Z`,
  side: `M ${CX - outer.rx} ${CY} ${SIDE} A ${outer.rx} ${outer.ry} 0 0 1 ${CX - outer.rx} ${CY} Z`,
  foot: 'M 236 200 H 364 L 356 218 Q 353 224 346 224 H 254 Q 247 224 244 218 Z',
};
// The players sit between these points, in per cent of the width
const SPAN = { from: 7, to: 93 };

// The place of a player on the curve of the rim: across, and how far down the front edge is there. Names lean
// with the curve, as if they were painted on the bowl.
function placeAt(index: number, count: number) {
  const x = SPAN.from + ((SPAN.to - SPAN.from) * (index + 0.5)) / count;
  const u = ((x / 100) * WIDTH - CX) / outer.rx;
  const drop = Math.sqrt(Math.max(0, 1 - u * u));
  const slope = drop ? (-u / drop) * (outer.ry / outer.rx) : 0;
  return {
    '--x': x,
    '--head-y': ((CY + inner.ry * drop) / WIDTH) * 100,
    '--name-y': ((CY + outer.ry * drop) / WIDTH) * 100,
    '--lean': `${(Math.atan(slope) * 180) / Math.PI}deg`,
  } as CSSProperties;
}

// The players of a waiting room sit in the bowl, with their names on its side. A new player drops in from
// above.
export default function PlayerBowl({
  players, capacity, hostId, myUserId, bubbles, matchWins = {}, showFree = false, onAddBot, onRemoveBot,
}: PlayerBowlProps) {
  const free = showFree ? capacity - players.length : 0;
  const places = Math.max(players.length + free, 1);
  const last = places - 1;
  const many = places > 4;
  return (
    <div className={`player-bowl ${many ? 'many' : ''}`} style={{ '--n': places } as CSSProperties}>
      <svg className="bowl-layer" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
        <ellipse className="bowl-inside" cx={CX} cy={CY} rx={inner.rx + 4} ry={inner.ry + 4} />
        <path className="bowl-rim" d={PATHS.back} />
      </svg>

      <div className="bowl-heads">
        <AnimatePresence initial={false}>
          {players.map((p, i) => {
            const wins = matchWins[p.userId] ?? 0;
            return (
              <motion.span
                key={p.userId}
                layout="position"
                className={`bowl-head ${p.away ? 'away' : ''}`}
                style={placeAt(i, places)}
                initial={{ opacity: 0, y: -90 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -60, transition: { duration: 0.18 } }}
                transition={{ type: 'spring', stiffness: 320, damping: 21 }}
              >
                <Avatar player={p} />
                {/* The bubble of the outermost players is anchored to the edge, so that it does not go past
                    the screen */}
                <ChatBubble bubble={bubbles[p.userId] ?? null} side={i === 0 && places > 1 ? 'up-start' : i === last && places > 1 ? 'up-end' : 'up'} />
                {wins > 0 && <span className="match-wins" title="Games won in this room"><Icon name="trophy" size={13} />{wins}</span>}
                {p.isBot && onRemoveBot && (
                  <button className="remove-bot" onClick={() => onRemoveBot(p.userId)} aria-label={`Remove ${p.username}`}><Icon name="cross" size={14} /></button>
                )}
              </motion.span>
            );
          })}
        </AnimatePresence>
        {Array.from({ length: free }, (_, i) => (
          <span key={`free-${i}`} className="bowl-head" style={placeAt(players.length + i, places)}>
            {onAddBot && i === 0
              ? <button className="bowl-add" onClick={onAddBot} aria-label="Add a bot"><Icon name="plus" size={24} /></button>
              : <span className="bowl-free" />}
          </span>
        ))}
      </div>

      <svg className="bowl-layer" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
        <defs>
          <linearGradient id="bowl-side-shade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.35" className="bowl-shade-from" />
            <stop offset="1" className="bowl-shade-to" />
          </linearGradient>
        </defs>
        <path className="bowl-foot" d={PATHS.foot} />
        <path fill="url(#bowl-side-shade)" d={PATHS.side} />
        <path className="bowl-rim" d={PATHS.front} />
      </svg>

      <ul className="bowl-names" aria-label={`Players ${players.length}/${capacity}`}>
        {players.map((p, i) => (
          <li key={p.userId} className={`bowl-name ${i % 2 ? 'odd' : ''} ${p.away ? 'away' : ''}`} style={placeAt(i, places)} title={p.username}>
            {p.userId === hostId && <><Icon name="crown" size={13} /><span className="sr-only">Host: </span></>}
            <span>{p.userId === myUserId ? 'You' : p.username}</span>
          </li>
        ))}
        {onAddBot && free > 0 && (
          <li className={`bowl-name hint ${players.length % 2 ? 'odd' : ''}`} style={placeAt(players.length, places)} aria-hidden="true"><span>Add a bot</span></li>
        )}
      </ul>
    </div>
  );
}
