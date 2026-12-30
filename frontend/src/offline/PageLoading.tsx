import { useEffect, useState } from 'react';
import { BowlMark } from '../components/BowlLogo';

const SLOW_MS = 8_000;

// Between two pages, when the code of the next one is still on its way. A tap is answered at once, and the bowl comes only if
// the page is not here in a moment.
export default function PageLoading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="lobby-page" aria-busy="true">
      <main className="page-loading" role="status">
        <BowlMark size={72} />
        <span className={slow ? 'muted' : 'sr-only'}>{slow ? 'This takes longer than usual. Check your connection.' : 'Loading…'}</span>
        {slow && <button className="btn btn-secondary" onClick={() => window.location.reload()}>Try again</button>}
      </main>
    </div>
  );
}
