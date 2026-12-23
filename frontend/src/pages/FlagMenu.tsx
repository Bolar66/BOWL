import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { AuthError } from '../api/request';
import { getFlagRecords, type SoloRecord } from '../api/flags';
import { createQuizRoom } from '../api/quizRooms';
import AppHeader from '../components/AppHeader';
import Avatar from '../components/Avatar';
import BackLink from '../components/BackLink';
import BowlArt from '../components/BowlArt';
import Icon from '../components/Icon';
import JoinRoomForm from '../components/JoinRoomForm';
import Modal from '../components/Modal';
import { COUNT_OPTIONS, LEVELS, type QuizLevel } from '../constants/flags';
import { COMPACT_OR_LOW, useMedia } from '../hooks/useMedia';
import './Lobby.css';
import './Flags.css';

const RECORD_RETRIES = 10;
const RECORD_RETRY_MS = 3000;

// The lobby of the flag quiz: solo game, an own room for friends, joining with a code, and records
export default function FlagMenu() {
  const { token, logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<'solo' | 'room' | null>(null);
  const [error, setError] = useState('');
  const [recordsOpen, setRecordsOpen] = useState(false);
  const compact = useMedia(COMPACT_OR_LOW);
  const [level, setLevel] = useState<QuizLevel>('tourist');
  const [count, setCount] = useState(10);
  const [records, setRecords] = useState<{ key: string; list: SoloRecord[] | null } | null>(null);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof AuthError) { logout(); return; }
    setError(err instanceof Error ? err.message : 'Something went wrong');
  }, [logout]);

  const recordKey = `${level}-${count}`;
  // The records are fetched again every few seconds if the request fails (e.g. the server is just waking up):
  // the list does not get stuck in the loading view.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const key = `${level}-${count}`;
    const load = (attempt: number) => {
      getFlagRecords(token, level, count)
        .then(list => { if (!cancelled) setRecords({ key, list }); })
        .catch(err => {
          if (cancelled) return;
          if (err instanceof AuthError) { logout(); return; }
          setRecords({ key, list: null });
          if (attempt < RECORD_RETRIES) retryTimer = setTimeout(() => load(attempt + 1), RECORD_RETRY_MS);
        });
    };
    load(1);
    return () => { cancelled = true; clearTimeout(retryTimer); };
  }, [token, level, count, logout]);

  async function start(solo: boolean) {
    if (!token || busy) return;
    setBusy(solo ? 'solo' : 'room');
    setError('');
    try {
      const code = await createQuizRoom('flags', token, { solo });
      navigate(`/flag-quiz/${code}`);
    } catch (err) {
      handleError(err);
      setBusy(null);
    }
  }

  const shownRecords = records?.key === recordKey ? records.list : undefined;

  const recordLists = (
    <>
      <div className="seg level-seg" role="tablist" aria-label="Level">
        {LEVELS.map(l => (
          <button key={l.value} role="tab" aria-selected={level === l.value} className={level === l.value ? 'active' : ''} onClick={() => setLevel(l.value)} title={l.label} aria-label={l.label}>
            <Icon name={l.icon} size={18} /><span className="level-seg-label">{l.label}</span>
          </button>
        ))}
      </div>
      <div className="seg" role="tablist" aria-label="Length">
        {COUNT_OPTIONS.map(c => (
          <button key={c} role="tab" aria-selected={count === c} className={count === c ? 'active' : ''} onClick={() => setCount(c)}>{c} flags</button>
        ))}
      </div>
      {shownRecords === undefined ? (
        <p className="muted empty-stats">Loading…</p>
      ) : shownRecords === null ? (
        <p className="muted empty-stats">The records could not be loaded. Trying again…</p>
      ) : shownRecords.length === 0 ? (
        <p className="muted empty-stats">No results on this level yet. Play a solo game and set the first record!</p>
      ) : (
        <ol className="record-list">
          {shownRecords.map((r, i) => (
            <li key={r.userId} className={r.isMe ? 'me' : ''}>
              <span className={`rank ${i === 0 ? 'first' : ''}`}>{i + 1}</span>
              <Avatar player={{ userId: r.userId, username: r.username, avatarEmoji: r.avatarEmoji, avatarColor: r.avatarColor, avatarImage: r.avatarImage }} size={30} />
              <span className="record-name">{r.isMe ? 'You' : r.username}</span>
              <b className="record-score">{r.best.toLocaleString('en-GB')}</b>
            </li>
          ))}
        </ol>
      )}
    </>
  );

  return (
    <div className="lobby-page">
      <AppHeader left={<BackLink to="/games">Games</BackLink>} />

      <main className="lobby-main game-home">
        <section className="game-intro">
          <h1 className="page-title">Flag Quiz</h1>
          <BowlArt pieces="flags" />
          <p className="muted game-lead">Do you know the flags of the world? The faster you answer right, the more points you get.</p>
        </section>

        <div className="game-actions">
        {error && <p className="alert alert-danger" role="alert">{error}</p>}

        <div className="flag-mode-grid">
          <button className="flag-mode primary" onClick={() => start(false)} disabled={busy !== null}>
            <Icon name="friends" size={28} />
            <b>{busy === 'room' ? 'Creating…' : 'Play with friends'}</b>
            <span>Create a room and invite your friends</span>
          </button>
          <button className="flag-mode" onClick={() => start(true)} disabled={busy !== null}>
            <Icon name="target" size={28} />
            <b>{busy === 'solo' ? 'Opening…' : 'Play solo'}</b>
            <span>Practise and set records</span>
          </button>
        </div>

        <JoinRoomForm onJoin={(code) => navigate(`/flag-quiz/${code}`)} disabled={busy !== null} />

        {compact ? (
          <button className="setup-open" onClick={() => setRecordsOpen(true)}>
            <Icon name="trophy" size={24} />
            <span className="disclosure-text"><b>Records</b><span>Best results on every level</span></span>
            <Icon name="next" />
          </button>
        ) : (
          <section className="card records-card">
            <div className="section-head"><h2>Solo records</h2></div>
            {recordLists}
          </section>
        )}
        </div>
      </main>

      <Modal open={recordsOpen && compact} label="Solo records" onBackdrop={() => setRecordsOpen(false)}>
        <h2 className="sheet-title">Records</h2>
        <div className="records-card sheet-records">{recordLists}</div>
        <button className="btn btn-secondary btn-block" onClick={() => setRecordsOpen(false)}>Close</button>
      </Modal>
    </div>
  );
}
