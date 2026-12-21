import Icon from './Icon';
import RoomTools from './RoomTools';
import { MODE_LABEL } from '../constants/symbols';
import type { KpslRoom } from '../hooks/useKpslRoom';

// The top bar of the game room: pause or leave, details of the round, chat and sound
export default function KpslTopbar({ room, onExit, onOpenAudio }: {
  room: KpslRoom; onExit: () => void; onOpenAudio: () => void;
}) {
  const { roundNumber, chat } = room;
  const playing = room.inGame && !room.gameOver;
  const deciding = room.decider.length > 0;
  const leftLabel = playing ? 'Tauko kaikille' : 'Poistu huoneesta';
  return (
    <header className="room-topbar">
      <button className="icon-btn" onClick={playing ? room.togglePause : onExit} aria-label={leftLabel} title={leftLabel}>
        <Icon name={playing ? 'pause' : 'back'} size={22} />
      </button>
      <div className="room-topbar-center">
        {roundNumber !== null ? (
          <>
            <span className="topbar-round">{deciding ? 'Ratkaisukierros' : `Kierros ${roundNumber}`}</span>
            <span className="topbar-sub">{deciding ? 'Voittaja vie pelin' : `${MODE_LABEL[room.mode]}, ${room.winsRequired} voittoon`}</span>
          </>
        ) : (
          <span className="topbar-round">Kivi, paperi, sakset</span>
        )}
      </div>
      <RoomTools onOpenChat={chat.open} unread={chat.unread} onOpenAudio={onOpenAudio} />
    </header>
  );
}
