import { motion } from 'framer-motion';
import { MODE_LABEL } from '../constants/symbols';
import { useAudioSettings } from '../hooks/useAudioSettings';
import type { KpslRoom } from '../hooks/useKpslRoom';

// The top bar of the game room: pause or leave, details of the round, chat and sound
export default function KpslTopbar({ room, onExit, onOpenAudio }: {
  room: KpslRoom; onExit: () => void; onOpenAudio: () => void;
}) {
  const audioSettings = useAudioSettings();
  const { roundNumber, chat } = room;
  const playing = room.inGame && !room.gameOver;
  const leftLabel = playing ? 'Valikko' : 'Poistu huoneesta';
  return (
    <header className="room-topbar">
      <button className="icon-btn" onClick={playing ? room.togglePause : onExit} aria-label={leftLabel} title={leftLabel}>
        {playing ? '❙❙' : '←'}
      </button>
      <div className="room-topbar-center">
        {roundNumber !== null ? (
          <>
            <motion.span
              key={roundNumber}
              className="topbar-round"
              initial={{ scale: 1.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 400, damping: 18 }}
            >
              Kierros {roundNumber}
            </motion.span>
            <span className="eyebrow">{MODE_LABEL[room.mode]} · voittoon {room.winsRequired}</span>
          </>
        ) : (
          <span className="eyebrow">{room.inGame ? 'Peli alkaa' : 'Odotushuone'}</span>
        )}
      </div>
      <div className="room-topbar-right">
        <button
          className="icon-btn chat-btn"
          onClick={chat.open}
          aria-label={chat.unread ? `Chat ja emotet, ${chat.unread} uutta viestiä` : 'Chat ja emotet'}
          title="Chat ja emotet"
        >
          😀
          {chat.unread > 0 && <span className="unread">{chat.unread > 9 ? '9+' : chat.unread}</span>}
        </button>
        <button className="icon-btn" onClick={onOpenAudio} aria-label="Äänet" title="Äänet">
          {audioSettings.muted ? '🔇' : '🔊'}
        </button>
      </div>
    </header>
  );
}
