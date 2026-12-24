import { useCallback, useState } from 'react';
import Icon from './Icon';
import InviteFriendsSheet from './InviteFriendsSheet';
import type { Reached } from '../api/friends';
import { useAuth } from '../context/AuthContext';
import { useInviteOnArrival } from '../hooks/useInviteOnArrival';
import { useShareLink } from '../hooks/useShareLink';

// The code of the room and the ways to get friends in: a link for anyone, and an invite for a friend who has
// an account. The same block for all games.
export default function RoomInvite({ roomCode, path, message, memberIds }: {
  roomCode: string; path: string; message: string; memberIds: number[];
}) {
  const link = useShareLink({ roomCode, path, message });
  const { user } = useAuth();
  const [inviteOpen, setInviteOpen] = useState(false);
  // A friend whom the latest invite did not reach
  const [missed, setMissed] = useState<number | null>(null);
  const sent = useCallback((friendId: number, reached?: Reached) => {
    if (reached !== 'nowhere') return;
    setMissed(friendId);
    setInviteOpen(true);
  }, []);
  useInviteOnArrival(roomCode, !!user && memberIds.includes(user.id), sent);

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
      <InviteFriendsSheet 
        open={inviteOpen} onClose={() => { setInviteOpen(false); setMissed(null); }}
        roomCode={roomCode} memberIds={memberIds} link={link} missed={missed} onMissed={setMissed}
      />
    </section>
  );
}
