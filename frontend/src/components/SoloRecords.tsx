import { useEffect, useState, type ReactNode } from 'react';
import Avatar from './Avatar';
import Icon from './Icon';
import Modal from './Modal';
import type { SoloRecord } from '../api/flags';
import { AuthError } from '../api/request';
import { useAuth } from '../context/AuthContext';
import { COMPACT_OR_LOW, useMedia } from '../hooks/useMedia';

const RECORD_RETRIES = 10;
const RECORD_RETRY_MS = 3000;

// The solo records on the front page of a quiz. The quiz gives its own texts and what the records can be chosen by.
export default function SoloRecords({ text, noRecordsText, filters, load }: {
  text: string;
  noRecordsText: string;
  filters: ReactNode;
  // Keep it the same until the filters change (useCallback): a new one means that other records are loaded
  load: (token: string) => Promise<SoloRecord[]>;
}) {
  const { token, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const compact = useMedia(COMPACT_OR_LOW);
  const [records, setRecords] = useState<{ from: typeof load; list: SoloRecord[] | null } | null>(null);

  // The records are fetched again every few seconds if the request fails (e.g. the server is just waking up):
  // the list does not get stuck in the loading view.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const fetchList = (attempt: number) => {
      load(token)
        .then(list => { if (!cancelled) setRecords({ from: load, list }); })
        .catch(err => {
          if (cancelled) return;
          if (err instanceof AuthError) { logout(); return; }
          setRecords({ from: load, list: null });
          if (attempt < RECORD_RETRIES) retryTimer = setTimeout(() => fetchList(attempt + 1), RECORD_RETRY_MS);
        });
    };
    fetchList(1);
    return () => { cancelled = true; clearTimeout(retryTimer); };
  }, [token, load, logout]);

  const shown = records?.from === load ? records.list : undefined;
  const lists = (
    <>
      {filters}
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
    <>
      {compact ? (
        <button className="setup-open" onClick={() => setOpen(true)}>
          <Icon name="trophy" size={24} />
          <span className="disclosure-text"><b>Records</b><span>{text}</span></span>
          <Icon name="next" />
        </button>
      ) : (
        <section className="card records-card">
          <div className="section-head"><h2>Solo records</h2></div>
          {lists}
        </section>
      )}
      <Modal open={open && compact} label="Solo records" onBackdrop={() => setOpen(false)}>
        <h2 className="sheet-title">Records</h2>
        <div className="records-card sheet-records">{lists}</div>
        <button className="btn btn-secondary btn-block" onClick={() => setOpen(false)}>Close</button>
      </Modal>
    </>
  );
}
