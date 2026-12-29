import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { usePresence } from '../context/PresenceContext';
import { AuthError } from '../api/request';
import { getFriendProfile, removeFriend, type HeadToHead, type PublicProfile } from '../api/friends';
import type { FiftyTwoStats, FlagStatRow, HoldemStats, LastCardStats, ProfileStats, StatsRange, TriviaStatRow } from '../api/profile';
import FlagStatsPanel from '../components/FlagStatsPanel';
import GameSwitch, { type StatsGame } from '../components/GameSwitch';
import AppHeader from '../components/AppHeader';
import Avatar from '../components/Avatar';
import BackLink from '../components/BackLink';
import InviteToGameSheet from '../components/InviteToGameSheet';
import FiftyTwoStatsPanel from '../components/FiftyTwoStatsPanel';
import HoldemStatsPanel from '../components/HoldemStatsPanel';
import LastCardStatsPanel from '../components/LastCardStatsPanel';
import Modal from '../components/Modal';
import ProfileHeader from '../components/ProfileHeader';
import StatsPanel from '../components/StatsPanel';
import TriviaStatsPanel from '../components/TriviaStatsPanel';
import { usePageTitle } from '../hooks/usePageTitle';
import './Lobby.css';
import './Profile.css';
import './Friends.css';

const PRESENCE_LABEL = { playing: 'Playing now', online: 'Online', offline: 'Offline' };

// A friend's public profile: cover picture, bio, head-to-head games and statistics by time range
export default function PlayerProfile() {
  const { userId } = useParams();
  const id = Number(userId);
  const validId = Number.isInteger(id) && id > 0;
  const { token, user, logout } = useAuth();
  const { refresh } = usePresence();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [stats, setStats] = useState<ProfileStats | null>(null);
  const [headToHead, setHeadToHead] = useState<HeadToHead | null>(null);
  const [flagStats, setFlagStats] = useState<FlagStatRow[] | null>(null);
  const [flagHeadToHead, setFlagHeadToHead] = useState<HeadToHead | null>(null);
  const [triviaStats, setTriviaStats] = useState<TriviaStatRow[] | null>(null);
  const [triviaHeadToHead, setTriviaHeadToHead] = useState<HeadToHead | null>(null);
  const [lastCardStats, setLastCardStats] = useState<LastCardStats | null>(null);
  const [fiftyTwoStats, setFiftyTwoStats] = useState<FiftyTwoStats | null>(null);
  const [holdemStats, setHoldemStats] = useState<HoldemStats | null>(null);
  const [lastCardHeadToHead, setLastCardHeadToHead] = useState<HeadToHead | null>(null);
  const [fiftyTwoHeadToHead, setFiftyTwoHeadToHead] = useState<HeadToHead | null>(null);
  const [holdemHeadToHead, setHoldemHeadToHead] = useState<HeadToHead | null>(null);
  const [game, setGame] = useState<StatsGame>('kpsl');
  const [range, setRange] = useState<StatsRange>('all');
  const [loading, setLoading] = useState(false);
  // The address may have been typed by hand
  const [error, setError] = useState(validId ? '' : 'Player not found');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [inviting, setInviting] = useState(false);
  usePageTitle(profile?.username ?? 'Player');

  const handleError = useCallback((err: unknown) => {
    if (err instanceof AuthError) { logout(); return; }
    setError(err instanceof Error ? err.message : 'Something went wrong');
  }, [logout]);

  useEffect(() => {
    if (!token || !validId) return;
    let cancelled = false;
    getFriendProfile(token, id, range)
      .then(d => {
        if (cancelled) return;
        setProfile(d.profile);
        setStats(d.stats);
        setHeadToHead(d.headToHead);
        setFlagStats(d.flagStats);
        setFlagHeadToHead(d.flagHeadToHead);
        setTriviaStats(d.triviaStats);
        setTriviaHeadToHead(d.triviaHeadToHead);
        setLastCardStats(d.lastCardStats ?? null);
        setFiftyTwoStats(d.fiftyTwoStats ?? null);
        setHoldemStats(d.holdemStats ?? null);
        setLastCardHeadToHead(d.lastCardHeadToHead ?? null);
        setFiftyTwoHeadToHead(d.fiftyTwoHeadToHead ?? null);
        setHoldemHeadToHead(d.holdemHeadToHead ?? null);
      })
      .catch(handleError)
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, id, validId, range, handleError]);

  const h2h = { kpsl: headToHead, flags: flagHeadToHead, trivia: triviaHeadToHead, 'last-card': lastCardHeadToHead, 'fifty-two': fiftyTwoHeadToHead, holdem: holdemHeadToHead }[game];

  async function remove() {
    setBusy(true);
    try {
      await removeFriend(token!, id);
      refresh();
      navigate('/friends', { replace: true });
    } catch (err) {
      handleError(err);
      setBusy(false);
    }
  }

  return (
    <div className="lobby-page">
      <AppHeader left={<BackLink to="/friends">Friends</BackLink>} />

      <main className="lobby-main split">
        <div className="split-head">
          {error && <p className="alert alert-danger" role="alert">{error}</p>}
          {!profile && !error && <p className="muted">Loading…</p>}
        </div>

        {profile && (
          <>
            <div className="split-top">
            <ProfileHeader user={profile} badge={<span className={`presence ${profile.presence}`}>{PRESENCE_LABEL[profile.presence]}</span>}>
              <button className="btn btn-primary btn-sm" onClick={() => setInviting(true)}>Invite to a game</button>
            </ProfileHeader>
            </div>

            <div className="split-main">
            <GameSwitch value={game} onChange={setGame} />

            {h2h && user && (
              <section className="card h2h-card">
                <div className="section-head"><h2>Head to head</h2><span className="faint">{h2h.games} {h2h.games === 1 ? 'game' : 'games'}</span></div>
                {h2h.games === 0 ? (
                  <p className="muted empty-stats">You haven’t played against each other yet. Invite {profile.username} to a game!</p>
                ) : (
                  <div className="h2h">
                    <div className={`h2h-side ${h2h.myWins >= h2h.theirWins ? 'lead' : ''}`}>
                      <Avatar player={{ userId: user.id, username: user.username, avatarEmoji: user.avatarEmoji, avatarColor: user.avatarColor, avatarImage: user.avatarImage }} size={40} />
                      <b>{h2h.myWins}</b>
                      <span className="faint">You</span>
                    </div>
                    <span className="h2h-vs">–</span>
                    <div className={`h2h-side ${h2h.theirWins >= h2h.myWins ? 'lead' : ''}`}>
                      <Avatar player={{ userId: profile.id, username: profile.username, avatarEmoji: profile.avatarEmoji, avatarColor: profile.avatarColor, avatarImage: profile.avatarImage }} size={40} />
                      <b>{h2h.theirWins}</b>
                      <span className="faint">{profile.username}</span>
                    </div>
                  </div>
                )}
              </section>
            )}

            {stats && game === 'kpsl' && (
              <StatsPanel
                stats={stats}
                range={range}
                onRangeChange={(next) => { setLoading(true); setRange(next); }}
                own={false}
                loading={loading}
              />
            )}

            {flagStats && game === 'flags' && (
              <FlagStatsPanel
                stats={flagStats}
                range={range}
                onRangeChange={(next) => { setLoading(true); setRange(next); }}
                own={false}
                loading={loading}
              />
            )}

            {triviaStats && game === 'trivia' && (
              <TriviaStatsPanel
                stats={triviaStats}
                range={range}
                onRangeChange={(next) => { setLoading(true); setRange(next); }}
                own={false}
                loading={loading}
              />
            )}

            {lastCardStats && game === 'last-card' && (
              <LastCardStatsPanel
                stats={lastCardStats}
                range={range}
                onRangeChange={(next) => { setLoading(true); setRange(next); }}
                own={false}
                loading={loading}
              />
            )}

            {fiftyTwoStats && game === 'fifty-two' && (
              <FiftyTwoStatsPanel
                stats={fiftyTwoStats}
                range={range}
                onRangeChange={(next) => { setLoading(true); setRange(next); }}
                own={false}
                loading={loading}
              />
            )}

            {holdemStats && game === 'holdem' && (
              <HoldemStatsPanel
                stats={holdemStats}
                range={range}
                onRangeChange={(next) => { setLoading(true); setRange(next); }}
                own={false}
                loading={loading}
              />
            )}

            </div>

            <button className="btn btn-ghost btn-block split-bottom" onClick={() => setConfirmRemove(true)}>Remove friend</button>
          </>
        )}
      </main>

      <InviteToGameSheet friend={inviting ? profile : null} onClose={() => setInviting(false)} />

      <Modal open={confirmRemove} label="Remove friend" onBackdrop={() => setConfirmRemove(false)}>
        <h2 className="sheet-title">Remove {profile?.username} from your friends?</h2>
        <p className="sheet-sub">You’ll no longer see each other’s profiles. You can add each other again later with a friend code.</p>
        <div className="sheet-actions">
          <button className="btn btn-danger btn-block" onClick={remove} disabled={busy}>Remove friend</button>
          <button className="btn btn-ghost btn-block" onClick={() => setConfirmRemove(false)}>Cancel</button>
        </div>
      </Modal>
    </div>
  );
}
