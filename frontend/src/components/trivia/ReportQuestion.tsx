import { useRef, useState } from 'react';
import { REPORT_REASONS, type ReportReason } from '../../../../shared/trivia';
import { reportQuestion } from '../../api/feedback';
import { useAuth } from '../../context/AuthContext';
import Icon from '../Icon';

// "Something wrong?" beside the answer of a question. The first tap already tells about it, because the show goes on, and the
// reason can be added if there is time.
export default function ReportQuestion({ id }: { id: string }) {
  const { token } = useAuth();
  const [state, setState] = useState<'idle' | 'asking' | 'done' | 'failed'>('idle');
  // One message at a time, so that the reason never comes before the report itself
  const sending = useRef(Promise.resolve());

  function send(reason: ReportReason | null) {
    setState(reason ? 'done' : 'asking');
    sending.current = sending.current.then(() => reportQuestion(token!, id, reason)).catch(() => setState('failed'));
  }

  if (state === 'asking') {
    return (
      <div className="report asking" role="group" aria-label="What is wrong?">
        <span>Thanks! What is it?</span>
        {(Object.keys(REPORT_REASONS) as ReportReason[]).map(reason => (
          <button key={reason} onClick={() => send(reason)}>{REPORT_REASONS[reason].split(' ')[0]}</button>
        ))}
      </div>
    );
  }
  if (state === 'done') return <p className="report" role="status"><Icon name="check" size={16} /> Reported, thank you</p>;
  return (
    <div className="report">
      <button onClick={() => send(null)}><Icon name="flag" size={15} /> {state === 'failed' ? 'Sending failed. Try again' : 'Something wrong?'}</button>
    </div>
  );
}
