import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { AuthError } from '../api/request';
import { deleteMyAccount, getMyProfile, setPassword, type FiftyTwoStats, type FlagStatRow, type HoldemStats, type LastCardStats, type Profile as ProfileData, type ProfileChanges, type ProfileStats, type StatsRange, type TriviaStatRow } from '../api/profile';
import AppHeader from '../components/AppHeader';
import BackLink from '../components/BackLink';
import FlagStatsPanel from '../components/FlagStatsPanel';
import GameSwitch, { type StatsGame } from '../components/GameSwitch';
import PendingEmail from '../components/PendingEmail';
import FiftyTwoStatsPanel from '../components/FiftyTwoStatsPanel';
import HoldemStatsPanel from '../components/HoldemStatsPanel';
import LastCardStatsPanel from '../components/LastCardStatsPanel';
import PlayingStyle from '../components/PlayingStyle';
import ProfileEditor from '../components/ProfileEditor';
import ProfileHeader from '../components/ProfileHeader';
import StatsPanel from '../components/StatsPanel';
import TriviaStatsPanel from '../components/TriviaStatsPanel';
import Modal from '../components/Modal';
import { usePageTitle } from '../hooks/usePageTitle';
import { useSaveProfile } from '../hooks/useSaveProfile';
import { setThemePreference, useThemePreference, type ThemePreference } from '../constants/theme';
import './Lobby.css';
import './Profile.css';

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'Automatic' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
];

export default function Profile() {
  const { token, user, setAuth, logout, signOut } = useAuth();
  const saveProfile = useSaveProfile();
  const theme = useThemePreference();
  usePageTitle('Profile');
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [stats, setStats] = useState<ProfileStats | null>(null);
  const [flagStats, setFlagStats] = useState<FlagStatRow[] | null>(null);
  const [triviaStats, setTriviaStats] = useState<TriviaStatRow[] | null>(null);
  const [lastCardStats, setLastCardStats] = useState<LastCardStats | null>(null);
  const [fiftyTwoStats, setFiftyTwoStats] = useState<FiftyTwoStats | null>(null);
  const [holdemStats, setHoldemStats] = useState<HoldemStats | null>(null);
  const [game, setGame] = useState<StatsGame>('kpsl');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [range, setRange] = useState<StatsRange>('all');
  const [loadingStats, setLoadingStats] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');

  async function handleDelete() {
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteMyAccount(token!, profile?.isGuest ? undefined : deletePassword);
      logout();
    } catch (err) {
      setDeleting(false);
      if (err instanceof AuthError) { handleError(err); return; }
      // Wrong password: the dialog stays open, so that the password can be typed again
      setDeleteError(err instanceof Error ? err.message : 'Deleting failed');
    }
  }

  function closeDelete() {
    setConfirmDelete(false);
    setDeletePassword('');
    setDeleteError('');
  }

  const handleError = useCallback((err: unknown) => {
    if (err instanceof AuthError) { logout(); return; }
    setError(err instanceof Error ? err.message : 'Something went wrong');
  }, [logout]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    getMyProfile(token, range)
      .then(data => { if (!cancelled) { setProfile(data.profile); setStats(data.stats); setFlagStats(data.flagStats); setTriviaStats(data.triviaStats); setLastCardStats(data.lastCardStats ?? null); setFiftyTwoStats(data.fiftyTwoStats ?? null); setHoldemStats(data.holdemStats ?? null); } })
      .catch(handleError)
      .finally(() => { if (!cancelled) setLoadingStats(false); });
    return () => { cancelled = true; };
  }, [token, range, handleError]);

  function changeRange(next: StatsRange) {
    setLoadingStats(true);
    setRange(next);
  }

  async function handleSave(changes: ProfileChanges) {
    setProfile(await saveProfile(changes));
  }

  const displayed = profile ?? (user ? { id: user.id, username: user.username, avatarEmoji: user.avatarEmoji ?? null, avatarColor: user.avatarColor ?? null, avatarImage: user.avatarImage ?? null } : null);

  return (
    <div className="lobby-page">
      <AppHeader left={<BackLink to="/games">Games</BackLink>} />

      <main className="lobby-main split">
        <div className="split-head">
        {error && <p className="alert alert-danger" role="alert">{error}</p>}
        </div>

        <div className="split-top">
        {displayed && (
          <ProfileHeader user={profile ?? displayed} badge={profile?.isGuest ? <span className="badge">Guest</span> : undefined}>
            <div className="profile-edit">
              <button className="btn btn-secondary btn-sm" onClick={() => setEditing(true)} disabled={!profile}>Edit profile</button>
              {profile?.puppet && <Link to="/puppet" className="btn btn-secondary btn-sm">Edit puppet</Link>}
            </div>
          </ProfileHeader>
        )}

        {profile && !profile.puppet && (
          <section className="card puppet-card">
            <span className="puppet-card-faces" aria-hidden="true"><i /><i /><i /></span>
            <h2>Make your own puppet</h2>
            <p className="muted">Pick a face, hair, a hat and clothes. The puppet becomes your profile picture.</p>
            <Link to="/puppet" className="btn btn-primary btn-block">Make a puppet</Link>
          </section>
        )}

        {profile?.isGuest && (
          <section className="card guest-card">
            <h2>Save your profile</h2>
            <p className="muted">
              You’re playing as a guest. With a password you keep your stats and can log in on any device.
            </p>
            <button className="btn btn-primary btn-block" onClick={() => setPasswordOpen(true)}>Add a password</button>
          </section>
        )}

        {profile?.pendingEmail && (
          <PendingEmail key={profile.pendingEmail} email={profile.pendingEmail} token={token!} onChange={() => setEditing(true)} onLogout={logout} />
        )}

        </div>

        <div className="split-main">
        {stats && <GameSwitch value={game} onChange={setGame} />}
        {stats && game === 'kpsl' && <StatsPanel stats={stats} range={range} onRangeChange={changeRange} own loading={loadingStats} />}
        {stats && game === 'kpsl' && <PlayingStyle token={token!} />}
        {flagStats && game === 'flags' && <FlagStatsPanel stats={flagStats} range={range} onRangeChange={changeRange} own loading={loadingStats} />}
        {triviaStats && game === 'trivia' && <TriviaStatsPanel stats={triviaStats} range={range} onRangeChange={changeRange} own loading={loadingStats} />}
        {lastCardStats && game === 'last-card' && <LastCardStatsPanel stats={lastCardStats} range={range} onRangeChange={changeRange} own loading={loadingStats} />}
        {fiftyTwoStats && game === 'fifty-two' && <FiftyTwoStatsPanel stats={fiftyTwoStats} range={range} onRangeChange={changeRange} own loading={loadingStats} />}
        {holdemStats && game === 'holdem' && <HoldemStatsPanel stats={holdemStats} range={range} onRangeChange={changeRange} own loading={loadingStats} />}

        {!stats && !error && <p className="muted">Loading…</p>}
        </div>

        <div className="split-bottom">
        <section className="card theme-card">
          <div className="section-head"><h2>Appearance</h2></div>
          <div className="seg" role="radiogroup" aria-label="Theme">
            {THEME_OPTIONS.map(o => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={theme === o.value}
                className={theme === o.value ? 'active' : ''}
                onClick={() => setThemePreference(o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
          <p className="faint theme-note">Automatic follows the dark or light setting of your device.</p>
        </section>

        <section className="profile-actions">
          {profile && !profile.isGuest && (
            <button className="btn btn-secondary btn-block" onClick={() => setPasswordOpen(true)}>Change password</button>
          )}
          {/* A guest is warned first, so it has to be known who is logging out */}
          <button className="btn btn-ghost btn-block" disabled={!profile && !error} onClick={() => (profile?.isGuest ? setConfirmLogout(true) : signOut())}>
            Log out
          </button>
          <div className="profile-links">
            <span className="profile-links-main">
              <Link to="/privacy">Privacy</Link>
              <Link to="/about">About and terms</Link>
            </span>
            <button className="link-danger" onClick={() => setConfirmDelete(true)}>Delete account</button>
          </div>
        </section>
        </div>
      </main>

      {profile && <ProfileEditor open={editing} profile={profile} onClose={() => setEditing(false)} onSave={handleSave} />}

      {profile && (
        <PasswordSheet
          open={passwordOpen}
          isGuest={profile.isGuest}
          onClose={() => setPasswordOpen(false)}
          onSubmit={async (password, current) => {
            const data = await setPassword(token!, password, current);
            setProfile(data.profile);
            // Changing the password revokes old tokens: this device goes on with the new one
            if (user) setAuth(data.token, user);
          }}
        />
      )}

      <Modal open={confirmDelete} label="Delete account" onBackdrop={() => !deleting && closeDelete()}>
        <h2 className="sheet-title">Delete your account?</h2>
        <p className="sheet-sub">Your account, profile picture, game history and stats will be deleted permanently. This can’t be undone.</p>
        {profile && !profile.isGuest && (
          <label className="field">
            <span className="field-label">Confirm with your password</span>
            <input className="input" type="password" autoComplete="current-password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} />
          </label>
        )}
        {deleteError && <p className="alert alert-danger" role="alert">{deleteError}</p>}
        <div className="sheet-actions">
          <button className="btn btn-danger btn-block" onClick={handleDelete} disabled={deleting || (!!profile && !profile.isGuest && !deletePassword)}>
            {deleting ? 'Deleting…' : 'Delete account permanently'}
          </button>
          <button className="btn btn-ghost btn-block" onClick={closeDelete} disabled={deleting}>Cancel</button>
        </div>
      </Modal>

      <Modal open={confirmLogout} label="Log out" onBackdrop={() => setConfirmLogout(false)}>
        <h2 className="sheet-title">Log out?</h2>
        <p className="sheet-sub">You’re playing as a guest without a password. If you log out, you can’t get back to this profile and its stats.</p>
        <div className="sheet-actions">
          <button className="btn btn-primary btn-block" onClick={() => { setConfirmLogout(false); setPasswordOpen(true); }}>Add a password first</button>
          <button className="btn btn-danger btn-block" onClick={signOut}>Log out anyway</button>
          <button className="btn btn-ghost btn-block" onClick={() => setConfirmLogout(false)}>Cancel</button>
        </div>
      </Modal>
    </div>
  );
}

function PasswordSheet({ open, isGuest, onClose, onSubmit }: {
  open: boolean; isGuest: boolean; onClose: () => void; onSubmit: (password: string, current?: string) => Promise<void>;
}) {
  const [password, setPasswordValue] = useState('');
  const [current, setCurrent] = useState('');
  const [error, setError] = useState('');
  // Who saved it: a guest is no longer a guest when the message is shown
  const [savedBy, setSavedBy] = useState<'guest' | 'member' | null>(null);
  const [saving, setSaving] = useState(false);

  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) { setPasswordValue(''); setCurrent(''); setError(''); setSavedBy(null); }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSubmit(password, isGuest ? undefined : current);
      setSavedBy(isGuest ? 'guest' : 'member');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} label="Password" onBackdrop={onClose}>
      {savedBy ? (
        <>
          <h2 className="sheet-title">{savedBy === 'guest' ? 'Profile saved' : 'Password changed'}</h2>
          <p className="sheet-sub">{savedBy === 'guest' ? 'You can now log in on any device with your username and password.' : 'Use the new password the next time you log in.'}</p>
          <button className="btn btn-primary btn-block" onClick={onClose}>Got it</button>
        </>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="sheet-title">{isGuest ? 'Add a password' : 'Change password'}</h2>
          {!isGuest && (
            <label className="field">
              <span className="field-label">Current password</span>
              <input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
            </label>
          )}
          <label className="field">
            <span className="field-label">{isGuest ? 'Password' : 'New password'}</span>
            <input className="input" type="password" autoComplete="new-password" placeholder="at least 8 characters" value={password} onChange={(e) => setPasswordValue(e.target.value)} required minLength={8} />
          </label>
          {error && <p className="alert alert-danger" role="alert">{error}</p>}
          <div className="sheet-actions">
            <button className="btn btn-primary btn-block" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
            <button className="btn btn-ghost btn-block" type="button" onClick={onClose}>Cancel</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
