import { apiAsset } from '../../config';
import RevealStrip from './RevealStrip';
import type { FlagReveal } from './types';

// A fallback view for coming back to the room during a reveal (the question is not stored)
export default function FlagRevealView({ reveal, myUserId }: { reveal: FlagReveal; myUserId?: number }) {
  return (
    <div className="flag-question">
      <div className="flag-stage"><div className="flag-frame"><img src={apiAsset(reveal.image)} alt="" draggable={false} /></div></div>
      <div className="flag-prompt-slot"><p className={`flag-correct-name ${reveal.name.length > 22 ? 'long' : ''}`}>{reveal.name}</p></div>
      <RevealStrip reveal={reveal} mine={reveal.results.find(r => r.userId === myUserId)} />
    </div>
  );
}
