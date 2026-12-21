import { apiAsset } from '../../config';
import RevealStrip from './RevealStrip';
import type { FlagPlayer, FlagReveal } from './types';

// A fallback view for coming back to the room during a reveal (the question is not stored)
export default function FlagRevealView({ reveal, myUserId, players }: { reveal: FlagReveal; myUserId?: number; players: FlagPlayer[] }) {
  const mine = reveal.results.find(r => r.userId === myUserId);
  return (
    <div className="flag-question">
      <div className="flag-frame"><img src={apiAsset(reveal.image)} alt={reveal.name} draggable={false} /></div>
      <p className="flag-correct-name">{reveal.name}</p>
      <RevealStrip reveal={reveal} mine={mine} myUserId={myUserId} players={players} />
    </div>
  );
}
