import { useState } from 'react';
import Icon from './Icon';
import InviteFriendsSheet from './InviteFriendsSheet';
import { useShareLink } from '../hooks/useShareLink';

// The code of the room and the ways to get friends in: a link for anyone, and an invite for a friend who has
// an account. The same block for both games.
export default function RoomInvite({ roomCode, path, message, memberIds }: {
  roomCode: string; path: string; message: string; memberIds: number[];
}) {
  const link = useShareLink({ roomCode, path, message });
  const [inviteOpen, setInviteOpen] = useState(false);

  return (
    <section className="room-invite">
      <p className="eyebrow">Room code</p>
      <div className="code-big" role="img" aria-label={`Room code ${roomCode.split('').join(' ')}`}>
        {roomCode.split('').map((c, i) => <span key={i}>{c}</span>)}
      </div>
      <div className="invite-buttons">
        <button className="btn btn-secondary" onClick={link.share}>
          <Icon name={link.copied ? 'check' : 'share'} />{link.copied ? 'Copied' : 'Share link'}
        </button>
        <button className="btn btn-secondary" onClick={() => setInviteOpen(true)}><Icon name="friends" />Invite a friend</button>
      </div>
      {link.linkToCopy && <p className="share-link">{link.linkToCopy}</p>}
      <InviteFriendsSheet open={inviteOpen} onClose={() => setInviteOpen(false)} roomCode={roomCode} memberIds={memberIds} link={link} />
    </section>
  );
}
