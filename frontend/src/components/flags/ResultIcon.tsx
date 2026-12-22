import Icon from '../Icon';
import type { Correctness } from './types';

const LABEL: Record<Correctness, string> = { full: 'oikein', half: 'melkein oikein', wrong: 'väärin', none: 'ei vastausta' };

// The result of one answer as a small round token
export default function ResultIcon({ result }: { result: Correctness }) {
  return (
    <span className={`result-token ${result}`} role="img" aria-label={LABEL[result]}>
      {result === 'half' ? '½' : <Icon name={result === 'full' ? 'check' : result === 'wrong' ? 'cross' : 'minus'} size={14} />}
    </span>
  );
}
