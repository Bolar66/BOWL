import type { CSSProperties } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Avatar, { type AvatarData } from './Avatar';
import ChatBubble, { type BubbleData } from './ChatBubble';
import Icon from './Icon';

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

// The players of a waiting room sit in the bowl: the heads stick out over the rim, and the names are on the
// side of the bowl. A new player drops in from above.
export default function PlayerBowl({
  players, capacity, hostId, myUserId, bubbles, matchWins = {}, showFree = false, onAddBot, onRemoveBot,
}: PlayerBowlProps) {
  const free = showFree ? capacity - players.length : 0;
  const places = Math.max(players.length + free, 1);
  const last = places - 1;
  return (
    <ul className={`player-bowl ${places > 4 ? 'many' : ''}`} style={{ '--n': places } as CSSProperties} aria-label={`Pelaajat ${players.length}/${capacity}`}>
      <AnimatePresence initial={false}>
        {players.map((p, i) => {
          const wins = matchWins[p.userId] ?? 0;
          return (
            <motion.li
              key={p.userId}
              layout
              className={p.away ? 'away' : ''}
              initial={{ opacity: 0, y: -90 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -60, transition: { duration: 0.18 } }}
              transition={{ type: 'spring', stiffness: 320, damping: 20 }}
            >
              <span className="bowl-seat">
                <Avatar player={p} size={places > 4 ? 44 : 64} />
                {/* The bubble of the outermost players is anchored to the edge, so that it does not go past the
                    screen */}
                <ChatBubble bubble={bubbles[p.userId] ?? null} side={i === 0 && places > 1 ? 'up-start' : i === last && places > 1 ? 'up-end' : 'up'} />
                {wins > 0 && <span className="match-wins" title="Voitetut pelit tässä huoneessa"><Icon name="trophy" size={13} />{wins}</span>}
                {p.isBot && onRemoveBot && (
                  <button className="remove-bot" onClick={() => onRemoveBot(p.userId)} aria-label={`Poista ${p.username}`}><Icon name="cross" size={14} /></button>
                )}
              </span>
              <span className="bowl-name" title={p.username}>
                {p.userId === hostId && <><Icon name="crown" size={13} /><span className="sr-only">Pelinjohtaja: </span></>}
                <span>{p.userId === myUserId ? 'Sinä' : p.username}</span>
              </span>
            </motion.li>
          );
        })}
      </AnimatePresence>
      {Array.from({ length: free }, (_, i) => (
        <li key={`free-${i}`} className="free">
          {onAddBot && i === 0
            ? <button className="bowl-seat bowl-add" onClick={onAddBot} aria-label="Lisää botti"><Icon name="plus" size={26} /></button>
            : <span className="bowl-seat bowl-free" />}
          <span className="bowl-name"><span>{onAddBot && i === 0 ? 'Lisää botti' : 'Vapaa'}</span></span>
        </li>
      ))}
    </ul>
  );
}
