import { useEffect } from 'react';

// In the place of a page that was never loaded on this device, when there is no connection to load it now
export default function MissingPage() {
  useEffect(() => {
    const again = () => window.location.reload();
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, []);
  return (
    <div className="lobby-page">
      <main className="missing-page">
        <h1 className="page-title">No internet connection</h1>
        <p className="muted">This page opens by itself when your device is online again.</p>
        <a className="btn btn-primary" href="/games">Back to Games</a>
      </main>
    </div>
  );
}
