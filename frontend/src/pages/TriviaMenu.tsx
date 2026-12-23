import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { TRIVIA_COUNTS } from '../../../shared/trivia';
import { AuthError } from '../api/request';
import type { SoloRecord } from '../api/flags';
import { createQuizRoom } from '../api/quizRooms';
import { getTriviaRecords } from '../api/trivia';
import AppHeader from '../components/AppHeader';
import Avatar from '../components/Avatar';
import BackLink from '../components/BackLink';
import BowlArt from '../components/BowlArt';
import Icon from '../components/Icon';
import JoinRoomForm from '../components/JoinRoomForm';
import Modal from '../components/Modal';
import { SHOW_NAME } from '../constants/trivia';
import { useAuth } from '../context/AuthContext';
import { COMPACT_OR_LOW, useMedia } from '../hooks/useMedia';
import { usePageTitle } from '../hooks/usePageTitle';
import './Lobby.css';
import './Flags.css';

const RECORD_RETRIES = 10;
const RECORD_RETRY_MS = 3000;

// The front page of the trivia show: a room for friends, a solo game, joining with a code, and records
export default function TriviaMenu() {
  const { token, logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<'solo' | 'room' | null>(null);
  const [error, setError] = useState('');
  const [recordsOpen, setRecordsOpen] = useState(false);
  const compact = useMedia(COMPACT_OR_LOW);
  const [count, setCount] = useState(TRIVIA_COUNTS[0]!);
  const [records, setRecords] = useState<{ count: number; list: SoloRecord[] | null } | null>(null);
  usePageTitle(SHOW_NAME);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof AuthError) { logout(); return; }
    setError(err instanceof Error ? err.message : 'Something went wrong');
  }, [logout]);

  // The records are fetched again every few seconds if the request fails (e.g. the server is just waking up)
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt: number) => {
      getTriviaRecords(token, count)
        .then(list => { if (!cancelled) setRecords({ count, list }); })
        .catch(err => {
          if (cancelled) return;
          if (err instanceof AuthError) { logout(); return; }
          setRecords({ count, list: null });
          if (attempt < RECORD_RETRIES) retryTimer = setTimeout(() => load(attempt + 1), RECORD_RETRY_MS);
        });
    };
    load(1);
    return () => { cancelled = true; clearTimeout(retryTimer); };
  }, [token, count, logout]);

  async function start(solo: boolean) {
    if (!token || busy) return;
    setBusy(solo ? 'solo' : 'room');
    setError('');
    try {
      navigate(`/trivia/${await createQuizRoom('trivia', token, { solo })}`);
    } catch (err) {
      handleError(err);
      setBusy(null);
    }
  }

  const shown = records?.count === count ? records.list : undefined;
  const recordLists = (
    <>
      <div className="seg" role="tablist" aria-label="Length">
        {TRIVIA_COUNTS.map(c => (
          <button key={c} role="tab" aria-selected={count === c} className={count === c ? 'active' : ''} onClick={() => setCount(c)}>{c}<span className="sr-only"> questions</span></button>
        ))}
      </div>
      {shown === undefined ? (
        <p className="muted empty-stats">Loading…</p>
      ) : shown === null ? (
        <p className="muted empty-stats">The records could not be loaded. Trying again…</p>
      ) : shown.length === 0 ? (
        <p className="muted empty-stats">No results with {count} questions yet. Play a solo game and set the first record!</p>
      ) : (
        <ol className="record-list">
          {shown.map((r, i) => (
            <li key={r.userId} className={r.isMe ? 'me' : ''}>
              <span className={`rank ${i === 0 ? 'first' : ''}`}>{i + 1}</span>
              <Avatar player={r} size={30} />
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
          <h1 className="page-title">{SHOW_NAME}</h1>
          <BowlArt pieces="trivia" />
          <p className="muted game-lead">A trivia show in a TV studio, hosted by a bowl. Pick your topics, win the pots and steal the ones that others miss.</p>
        </section>

        <div className="game-actions">
          {error && <p className="alert alert-danger" role="alert">{error}</p>}

          <div className="flag-mode-grid">
            <button className="flag-mode primary" onClick={() => start(false)} disabled={busy !== null}>
              <Icon name="friends" size={28} />
              <b>{busy === 'room' ? 'Creating…' : 'Play with friends'}</b>
              <span>Create a room for <span className="nowrap">2–6 players</span></span>
            </button>
            <button className="flag-mode" onClick={() => start(true)} disabled={busy !== null}>
              <Icon name="target" size={28} />
              <b>{busy === 'solo' ? 'Opening…' : 'Play solo'}</b>
              <span>Practise and set records</span>
            </button>
          </div>

          <JoinRoomForm onJoin={code => navigate(`/trivia/${code}`)} disabled={busy !== null} />

          {compact ? (
            <button className="setup-open" onClick={() => setRecordsOpen(true)}>
              <Icon name="trophy" size={24} />
              <span className="disclosure-text"><b>Records</b><span>Best solo results</span></span>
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
