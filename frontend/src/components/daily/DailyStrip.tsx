import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DAILY_TASKS, rightOnes } from '../../../../shared/daily';
import { DAILY_NAME, dailyDone, today } from '../../constants/daily';
import { useAuth } from '../../context/AuthContext';
import DailyBowl from './DailyBowl';
import './DailyStrip.css';

// The bowl of today on the front page: the date, and the result when it is done
export default function DailyStrip() {
  const { user } = useAuth();
  const [credits] = useState(() => dailyDone(user?.id));
  return (
    <Link to="/daily" className="daily-strip">
      <DailyBowl date={String(Number(today().slice(8)))} credits={credits ?? []} still />
      <span className="daily-strip-text">
        <b>{DAILY_NAME}</b>
        <span>{credits ? `${rightOnes(credits)} of ${DAILY_TASKS} right today` : 'Five tasks, the same for everyone'}</span>
      </span>
      <span className="daily-strip-go">{credits ? 'Result' : 'Play'}</span>
    </Link>
  );
}
