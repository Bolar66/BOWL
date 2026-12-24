import { useEffect, useState } from 'react';
import Icon from './Icon';
import Modal from './Modal';
import Avatar from './Avatar';
import { useAuth } from '../context/AuthContext';
import { getFriends, inviteFriend, type FriendLists, type Reached } from '../api/friends';
import type { useShareLink } from '../hooks/useShareLink';
import '../pages/Friends.css';

// The notice of the invite is on the friend's screen for this long. After it the friend can be invited again.
const INVITED_MS = 20_000;
const INVITED_LABEL: Record<Reached, string> = { app: 'Invited', phone: 'Sent to phone', nowhere: 'Not reached' };
const PRESENCE_LABEL = { playing: 'Playing now', online: 'Online', offline: 'Offline' };

// Inviting friends from the lobby of a game room: the friend gets a notification that leads straight to the
// room. A player without friends in the app, such as a guest, sends the link of the room instead.
export default function InviteFriendsSheet({ open, onClose, roomCode, memberIds, link, missed, onMissed }: {
  open: boolean; onClose: () => void; roomCode: string; memberIds: number[]; link: ReturnType<typeof useShareLink>;
  missed: number | null; onMissed: (friendId: number | null) => void;
}) {
  const { token } = useAuth();
  const [lists, setLists] = useState<FriendLists | null>(null);
  const [error, setError] = useState('');
  // The friends who were invited a moment ago, when, and where the invite was shown
  const [invited, setInvited] = useState<Map<number, { at: number; reached: Reached }>>(new Map());
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !token) return;
    let cancelled = false;
    getFriends(token)
      .then(l => {
        if (cancelled) return;
        setLists(l);
        setError('');
        setInvited(prev => new Map([...prev].filter(([, { at }]) => Date.now() - at < INVITED_MS)));
      })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : 'Your friends could not be loaded'); });
    return () => { cancelled = true; };
  }, [open, token]);

  async function invite(userId: number) {
    setBusy(userId);
    setError('');
    try {
      const { reached = 'app' } = await inviteFriend(token!, userId, roomCode);
      setInvited(prev => new Map(prev).set(userId, { at: Date.now(), reached }));
      onMissed(reached === 'nowhere' ? userId : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The invite failed');
    } finally {
      setBusy(null);
    }
  }

  const share = (
    <>
      <button className="btn btn-primary btn-block" onClick={link.share}>
        <Icon name={link.copied ? 'check' : 'share'} />{link.copied ? 'Copied' : 'Share link'}
      </button>
      {link.linkToCopy && <p className="share-link">{link.linkToCopy}</p>}
    </>
  );
  const away = lists?.friends.find(f => f.id === missed && !memberIds.includes(f.id));

  return (
    <Modal open={open} label="Invite friends" onBackdrop={onClose}>
      <h2 className="sheet-title">Invite friends</h2>
      {error && <p className="alert alert-warn">{error}</p>}
      {away && (
        <div className="invite-missed" role="status">
          <p><b>{away.username}</b> doesn’t have BOWL open or notifications on. Send them the link instead.</p>
          {share}
        </div>
      )}
      {lists && lists.friends.length === 0 && (
        <>
          <p className="sheet-sub">Send your friends the link of this room. They can join with just a nickname.</p>
          {share}
          <p className="faint invite-later">Friends you add on the Friends page appear here, and you can invite them with one press.</p>
        </>
      )}
      {lists && lists.friends.length > 0 && (
        <ul className="friend-list invite-list">
          {lists.friends.map(f => {
            const inRoom = memberIds.includes(f.id);
            const reached = invited.get(f.id)?.reached ?? (f.id === missed ? 'nowhere' : null);
            return (
              <li key={f.id} className="friend-row">
                <span className="friend-link">
                  <span className={`friend-avatar ${f.presence}`}>
                    <Avatar player={{ userId: f.id, username: f.username, avatarEmoji: f.avatarEmoji, avatarColor: f.avatarColor, avatarImage: f.avatarImage }} size={40} />
                  </span>
                  <span className="friend-main">
                    <b>{f.username}</b>
                    <span className={`presence ${f.presence}`}>{PRESENCE_LABEL[f.presence]}</span>
                  </span>
                </span>
                <span className="friend-actions">
                  {inRoom ? (
                    <span className="faint">In the room</span>
                  ) : reached ? (
                    <span className={`invited ${reached}`}><Icon name={reached === 'nowhere' ? 'cross' : 'check'} size={16} />{INVITED_LABEL[reached]}</span>
                  ) : (
                    <button className="btn btn-primary btn-sm" onClick={() => invite(f.id)} disabled={busy === f.id}>Invite</button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {!lists && !error && <p className="sheet-sub">Loading…</p>}
      <button className="btn btn-ghost btn-block" onClick={onClose}>Close</button>
    </Modal>
  );
}
