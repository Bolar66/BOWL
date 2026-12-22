import { useState } from 'react';
import Icon from './Icon';
import Modal from './Modal';
import { useAuth } from '../context/AuthContext';
import { sendFeedback, type FeedbackCategory } from '../api/feedback';

const MAX_LENGTH = 1000;
const CATEGORIES: { value: FeedbackCategory; label: string }[] = [
  { value: 'bug', label: 'Bug' },
  { value: 'idea', label: 'Idea' },
  { value: 'other', label: 'Other' },
];

// Feedback from testers: a type and free text. The server adds the device details automatically.
export default function FeedbackSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { token } = useAuth();
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  function close() {
    onClose();
    if (status === 'sent') {
      setStatus('idle');
      setMessage('');
    }
    setError('');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !message.trim() || status === 'sending') return;
    setStatus('sending');
    setError('');
    try {
      await sendFeedback(token, category, message);
      setStatus('sent');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sending the feedback failed');
      setStatus('idle');
    }
  }

  return (
    <Modal open={open} label="Give feedback" onBackdrop={close}>
      {status === 'sent' ? (
        <>
          <div className="feedback-done" aria-hidden="true"><Icon name="check" size={36} /></div>
          <h2 className="sheet-title">Thanks for the feedback!</h2>
          <p className="sheet-sub">Every bug and idea helps to make the game better.</p>
          <button className="btn btn-primary btn-block" onClick={close}>Close</button>
        </>
      ) : (
        <form onSubmit={submit} className="feedback-form">
          <h2 className="sheet-title">Give feedback</h2>
          <p className="sheet-sub">Found a bug or something that could be better? Tell us about it.</p>
          <div className="seg" role="radiogroup" aria-label="Type of feedback">
            {CATEGORIES.map(c => (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={category === c.value}
                className={category === c.value ? 'active' : ''}
                onClick={() => setCategory(c.value)}
              >
                {c.label}
              </button>
            ))}
          </div>
          <textarea
            className="input feedback-text"
            rows={5}
            maxLength={MAX_LENGTH}
            placeholder={category === 'bug' ? 'What happened, and what were you doing?' : 'Write here…'}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            aria-label="Feedback"
          />
          {error && <p className="alert alert-danger" role="alert">{error}</p>}
          <div className="sheet-actions">
            <button className="btn btn-primary btn-block" type="submit" disabled={!message.trim() || status === 'sending'}>
              {status === 'sending' ? 'Sending…' : 'Send feedback'}
            </button>
            <button className="btn btn-ghost btn-block" type="button" onClick={close}>Cancel</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
