import { useState } from 'react';
import Icon from './Icon';
import InviteFriendsSheet from './InviteFriendsSheet';

// The code of the room and the ways to get friends in: a link for anyone, and an invite for a friend who has
// an account. The same block for both games.
export default function RoomInvite({ roomCode, path, message, memberIds }: {
  roomCode: string; path: string; message: string; memberIds: number[];
}) {
  const [copied, setCopied] = useState(false);
  // If the browser does not let the app copy, the link is shown so that it can be copied by hand
  const [showLink, setShowLink] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const url = `${window.location.origin}${path}`;

  async function share() {
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      // Cancelling the share is not an error
      await navigator.share({ title: 'BOWL', text: `${message} Huonekoodi ${roomCode}`, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setShowLink(true);
    }
  }

  return (
    <section className="room-invite">
      <p className="eyebrow">Huonekoodi</p>
      <div className="code-big" role="img" aria-label={`Huonekoodi ${roomCode.split('').join(' ')}`}>
        {roomCode.split('').map((c, i) => <span key={i}>{c}</span>)}
      </div>
      <div className="invite-buttons">
        <button className="btn btn-secondary" onClick={share}>
          <Icon name={copied ? 'check' : 'share'} />{copied ? 'Kopioitu' : 'Jaa linkki'}
        </button>
        <button className="btn btn-secondary" onClick={() => setInviteOpen(true)}><Icon name="friends" />Kutsu kaveri</button>
      </div>
      {showLink && <p className="share-link">{url}</p>}
      <InviteFriendsSheet open={inviteOpen} onClose={() => setInviteOpen(false)} roomCode={roomCode} memberIds={memberIds} />
    </section>
  );
}
