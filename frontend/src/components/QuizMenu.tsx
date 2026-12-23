import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import AppHeader from './AppHeader';
import Avatar from './Avatar';
import BackLink from './BackLink';
import BowlArt from './BowlArt';
import Icon from './Icon';
import JoinRoomForm from './JoinRoomForm';
import Modal from './Modal';
import { AuthError } from '../api/request';
import type { SoloRecord } from '../api/flags';
import { createQuizRoom } from '../api/quizRooms';
import { useAuth } from '../context/AuthContext';
import { COMPACT_OR_LOW, useMedia } from '../hooks/useMedia';
import { usePageTitle } from '../hooks/usePageTitle';
import '../pages/Lobby.css';
import '../pages/Flags.css';

const RECORD_RETRIES = 10;
const RECORD_RETRY_MS = 3000;

// The front page of a quiz: a room for friends, a solo game, joining with a code, and the solo records. Flag Quiz and
// Brain Bowl give only their own texts and what the records can be chosen by.
export default function QuizMenu({ kind, path, title, lead, roomText, recordsText, noRecordsText, recordFilters, loadRecords }: {
  kind: 'flags' | 'trivia';
  path: string;
  title: string;
  lead: string;
  roomText: ReactNode;
  recordsText: string;
  noRecordsText: string;
  recordFilters: ReactNode;
  // Keep it the same until the filters change (useCallback): a new one means that other records are loaded
  loadRecords: (token: string) => Promise<SoloRecord[]>;
}) {
  const { token, logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<'solo' | 'room' | null>(null);
  const [error, setError] = useState('');
  const [recordsOpen, setRecordsOpen] = useState(false);
  const compact = useMedia(COMPACT_OR_LOW);
  const [records, setRecords] = useState<{ from: typeof loadRecords; list: SoloRecord[] | null } | null>(null);
  usePageTitle(title);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof AuthError) { logout(); return; }
    setError(err instanceof Error ? err.message : 'Something went wrong');
  }, [logout]);

  // The records are fetched again every few seconds if the request fails (e.g. the server is just waking up):
  // the list does not get stuck in the loading view.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt: number) => {
      loadRecords(token)
        .then(list => { if (!cancelled) setRecords({ from: loadRecords, list }); })
        .catch(err => {
          if (cancelled) return;
          if (err instanceof AuthError) { logout(); return; }
          setRecords({ from: loadRecords, list: null });
          if (attempt < RECORD_RETRIES) retryTimer = setTimeout(() => load(attempt + 1), RECORD_RETRY_MS);
        });
    };
    load(1);
    return () => { cancelled = true; clearTimeout(retryTimer); };
  }, [token, loadRecords, logout]);

  async function start(solo: boolean) {
    if (!token || busy) return;
    setBusy(solo ? 'solo' : 'room');
    setError('');
    try {
      navigate(`${path}/${await createQuizRoom(kind, token, { solo })}`);
    } catch (err) {
      handleError(err);
      setBusy(null);
    }
  }

  const shown = records?.from === loadRecords ? records.list : undefined;
  const recordLists = (
    <>
      {recordFilters}
      {shown === undefined ? (
        <p className="muted empty-stats">Loading…</p>
      ) : shown === null ? (
        <p className="muted empty-stats">The records could not be loaded. Trying again…</p>
      ) : shown.length === 0 ? (
        <p className="muted empty-stats">{noRecordsText}</p>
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
          <h1 className="page-title">{title}</h1>
          <BowlArt pieces={kind} />
          <p className="muted game-lead">{lead}</p>
        </section>

        <div className="game-actions">
          {error && <p className="alert alert-danger" role="alert">{error}</p>}

          <div className="flag-mode-grid">
            <button className="flag-mode primary" onClick={() => start(false)} disabled={busy !== null}>
              <Icon name="friends" size={28} />
              <b>{busy === 'room' ? 'Creating…' : 'Play with friends'}</b>
              <span>{roomText}</span>
            </button>
            <button className="flag-mode" onClick={() => start(true)} disabled={busy !== null}>
              <Icon name="target" size={28} />
              <b>{busy === 'solo' ? 'Opening…' : 'Play solo'}</b>
              <span>Practise and set records</span>
            </button>
          </div>

          <JoinRoomForm onJoin={code => navigate(`${path}/${code}`)} disabled={busy !== null} />

          {compact ? (
            <button className="setup-open" onClick={() => setRecordsOpen(true)}>
              <Icon name="trophy" size={24} />
              <span className="disclosure-text"><b>Records</b><span>{recordsText}</span></span>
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
