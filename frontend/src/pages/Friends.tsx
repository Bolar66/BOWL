import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { usePresence } from '../context/PresenceContext';
import { AuthError, createGame } from '../api/games';
import { getMyProfile, regenerateFriendCode, type Profile } from '../api/profile';
import {
  acceptFriendRequest, formatFriendCode, getFriends, lookupFriendCode, removeFriend, sendFriendRequest,
  type FriendLists, type FriendUser, type Presence, type Relation,
} from '../api/friends';
import AppHeader from '../components/AppHeader';
import Avatar from '../components/Avatar';
import BackLink from '../components/BackLink';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import PushPrompt from '../components/PushPrompt';
import PushToggle from '../components/PushToggle';
import { shouldPromptPush } from '../constants/push';
import { usePageTitle } from '../hooks/usePageTitle';
import './Lobby.css';
import './Friends.css';

const CODE_CHARS = /[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/g;
const PRESENCE_LABEL: Record<Presence, string> = { playing: 'Playing now', online: 'Online', offline: 'Offline' };

function UserRow({ user, presence, children, to }: { user: FriendUser; presence?: Presence; children?: React.ReactNode; to?: string }) {
  const body = (
    <>
      <span className={`friend-avatar ${presence ?? ''}`}>
        <Avatar player={{ userId: user.id, username: user.username, avatarEmoji: user.avatarEmoji, avatarColor: user.avatarColor, avatarImage: user.avatarImage }} size={40} />
      </span>
      <span className="friend-main">
        <b>{user.username}</b>
        {presence && <span className={`presence ${presence}`}>{PRESENCE_LABEL[presence]}</span>}
      </span>
    </>
  );
  return (
    <li className="friend-row">
      {to ? <Link to={to} className="friend-link">{body}</Link> : <span className="friend-link">{body}</span>}
      {children && <span className="friend-actions">{children}</span>}
    </li>
  );
}

export default function Friends() {
  const { token, logout } = useAuth();
  const { version, refresh } = usePresence();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [lists, setLists] = useState<FriendLists | null>(null);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  // The search result remembers the code it was searched with, so that an old result is not shown after the
  // code changes
  const [lookup, setLookup] = useState<{ code: string; result?: { user: FriendUser; relation: Relation }; error?: string } | null>(null);
  const found = lookup?.code === code ? lookup.result ?? null : null;
  const lookupError = lookup?.code === code ? lookup.error ?? '' : '';
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmNewCode, setConfirmNewCode] = useState(false);
  const [pushPromptOpen, setPushPromptOpen] = useState(shouldPromptPush);
  usePageTitle('Friends');

  const handleError = useCallback((err: unknown) => {
    if (err instanceof AuthError) { logout(); return; }
    setError(err instanceof Error ? err.message : 'Something went wrong');
  }, [logout]);

  useEffect(() => {
    if (!token) return;
    getMyProfile(token, 'last5').then(d => setProfile(d.profile)).catch(handleError);
  }, [token, handleError]);

  useEffect(() => {
    if (!token || !profile || profile.isGuest) return;
    getFriends(token).then(setLists).catch(handleError);
  }, [token, profile, version, handleError]);

  // The search starts when the code has six characters, and updates when the friend list changes (e.g. a
  // request was accepted), so that the state does not stay at "Request sent"
  useEffect(() => {
    if (!token || code.length !== 6) return;
    let cancelled = false;
    lookupFriendCode(token, code)
      .then(result => { if (!cancelled) setLookup({ code, result }); })
      .catch(err => { if (!cancelled) setLookup({ code, error: err instanceof Error ? err.message : 'The search failed' }); });
    return () => { cancelled = true; };
  }, [token, code, version]);

  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key);
    setError('');
    try {
      await action();
      refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(null);
    }
  }

  async function sendRequest() {
    await run('send', async () => {
      const result = await sendFriendRequest(token!, code);
      setLookup(prev => prev?.result ? { ...prev, result: { ...prev.result, relation: result.relation } } : prev);
    });
  }

  async function inviteToNewRoom(friend: FriendUser) {
    await run(`invite-${friend.id}`, async () => {
      const game = await createGame(token!, 'classic', 3);
      // The invite is sent once you have joined the room yourself (Room takes care of it)
      navigate(`/room/${game.room_code}`, { state: { inviteFriendId: friend.id } });
    });
  }

  async function copyCode() {
    if (!profile?.friendCode) return;
    const text = formatFriendCode(profile.friendCode);
    try {
      if (navigator.share) {
        await navigator.share({ title: 'BOWL', text: `Add me as a friend in BOWL! My friend code: ${text}\n${window.location.origin}` });
      } else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch { /* sharing was cancelled */ }
  }

  async function newCode() {
    setConfirmNewCode(false);
    await run('code', async () => {
      const { friendCode } = await regenerateFriendCode(token!);
      setProfile(p => p && { ...p, friendCode });
    });
  }

  const relationText: Record<Relation, string> = {
    none: '', self: 'This is your own code', friends: 'You’re already friends', outgoing: 'Request sent', incoming: '',
  };

  return (
    <div className="lobby-page">
      <AppHeader left={<BackLink to="/games">Games</BackLink>} />

      <main className="lobby-main split">
        <div className="split-head">
          <h1 className="page-title">Friends</h1>
          {error && <p className="alert alert-danger" role="alert">{error}</p>}
        </div>

        {profile?.isGuest && (
          <section className="card guest-card split-top">
            <h2>Friends need an account</h2>
            <p className="muted">You’re playing as a guest. Add a password in your profile to get a friend code and add friends.</p>
            <Link to="/profile" className="btn btn-primary btn-block">Add a password</Link>
          </section>
        )}

        {profile && !profile.isGuest && (
          <>
            <div className="split-top">
            <section className="card code-card">
              <h2>Your code</h2>
              <div className="my-code">{profile.friendCode ? formatFriendCode(profile.friendCode) : '…'}</div>
              <div className="code-actions">
                <button className="btn btn-primary" onClick={copyCode}><Icon name={copied ? 'check' : 'share'} />{copied ? 'Copied' : 'Share code'}</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setConfirmNewCode(true)} disabled={busy === 'code'}>Change code</button>
              </div>
            </section>

            <section className="card add-card">
              <h2>Add a friend</h2>
              <input
                className="input code-input"
                placeholder="K7M-4QX"
                inputMode="text"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                aria-label="Your friend’s code"
                value={code.length > 3 ? `${code.slice(0, 3)}-${code.slice(3)}` : code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(CODE_CHARS, '').slice(0, 6))}
              />
              {lookupError && <p className="faint add-hint">{lookupError}</p>}
              {found && (
                <ul className="friend-list">
                  <UserRow user={found.user}>
                    {found.relation === 'none' || found.relation === 'incoming' ? (
                      <button className="btn btn-primary btn-sm" onClick={sendRequest} disabled={busy === 'send'}>
                        {found.relation === 'incoming' ? 'Accept' : 'Send request'}
                      </button>
                    ) : (
                      <span className="faint add-status">{relationText[found.relation]}</span>
                    )}
                  </UserRow>
                </ul>
              )}
            </section>
            </div>

            <div className="split-main">
            {lists && lists.incoming.length > 0 && (
              <section className="card">
                <div className="section-head"><h2>Friend requests</h2><span className="count-badge">{lists.incoming.length}</span></div>
                <ul className="friend-list">
                  {lists.incoming.map(u => (
                    <UserRow key={u.id} user={u}>
                      <button className="btn btn-primary btn-sm" onClick={() => run(`accept-${u.id}`, () => acceptFriendRequest(token!, u.id))} disabled={busy === `accept-${u.id}`}>Accept</button>
                      <button className="icon-btn" onClick={() => run(`decline-${u.id}`, () => removeFriend(token!, u.id))} aria-label={`Decline ${u.username}`}><Icon name="cross" size={20} /></button>
                    </UserRow>
                  ))}
                </ul>
              </section>
            )}

            <section className="card">
              <div className="section-head">
                <h2>Your friends</h2>
                {lists && <span className="faint">{lists.friends.filter(f => f.presence !== 'offline').length} online</span>}
              </div>
              {!lists ? (
                <p className="muted empty-stats">Loading…</p>
              ) : lists.friends.length === 0 ? (
                <p className="muted empty-stats">No friends yet. Share your code or add a friend with theirs.</p>
              ) : (
                <ul className="friend-list">
                  {lists.friends.map(f => (
                    <UserRow key={f.id} user={f} presence={f.presence} to={`/player/${f.id}`}>
                      <button className="btn btn-secondary btn-sm" onClick={() => inviteToNewRoom(f)} disabled={busy === `invite-${f.id}`}>
                        Invite to a game
                      </button>
                    </UserRow>
                  ))}
                </ul>
              )}
            </section>

            {lists && lists.outgoing.length > 0 && (
              <section className="card">
                <div className="section-head"><h2>Waiting for an answer</h2></div>
                <ul className="friend-list">
                  {lists.outgoing.map(u => (
                    <UserRow key={u.id} user={u}>
                      <button className="btn btn-ghost btn-sm" onClick={() => run(`cancel-${u.id}`, () => removeFriend(token!, u.id))}>Cancel</button>
                    </UserRow>
                  ))}
                </ul>
              </section>
            )}

            </div>

            <div className="split-bottom"><PushToggle /></div>
          </>
        )}
      </main>

      {/* Notifications are asked about once there is a friend who could send an invite */}
      <PushPrompt open={pushPromptOpen && !!lists && lists.friends.length > 0} onClose={() => setPushPromptOpen(false)} />

      <Modal open={confirmNewCode} label="Change friend code" onBackdrop={() => setConfirmNewCode(false)}>
        <h2 className="sheet-title">Change the code?</h2>
        <p className="sheet-sub">You get a new friend code, and the old one stops working. You keep your current friends.</p>
        <div className="sheet-actions">
          <button className="btn btn-primary btn-block" onClick={newCode}>Change code</button>
          <button className="btn btn-ghost btn-block" onClick={() => setConfirmNewCode(false)}>Cancel</button>
        </div>
      </Modal>
    </div>
  );
}
