import Icon from './Icon';
import { useAudioSettings } from '../hooks/useAudioSettings';

// Chat and sound at the right end of the top bar of a room. A solo game has no chat.
export default function RoomTools({ onOpenChat, unread = 0, onOpenAudio }: {
  onOpenChat?: () => void; unread?: number; onOpenAudio: () => void;
}) {
  const { muted } = useAudioSettings();
  return (
    <div className="room-topbar-right">
      {onOpenChat && (
        <button
          className="icon-btn"
          onClick={onOpenChat}
          aria-label={unread ? `Chat ja emotet, ${unread} uutta viestiä` : 'Chat ja emotet'}
          title="Chat ja emotet"
        >
          <Icon name="chat" size={22} />
          {unread > 0 && <span className="unread">{unread > 9 ? '9+' : unread}</span>}
        </button>
      )}
      <button className="icon-btn" onClick={onOpenAudio} aria-label={muted ? 'Äänet, mykistetty' : 'Äänet'} title="Äänet">
        <Icon name={muted ? 'soundOff' : 'sound'} size={22} />
      </button>
    </div>
  );
}
