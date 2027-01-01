import { useServerUpdate } from '../hooks/serverUpdate';
import MendedBowl from './MendedBowl';

interface Props {
  connected: boolean;
  // The server stopped the game for an update. The game goes on by itself when its players are back.
  stopped?: boolean;
}

// In a game: why nothing happens just now
export default function ConnectionNotice({ connected, stopped = false }: Props) {
  const updating = useServerUpdate();
  if (updating || (connected && stopped)) return (
    <div className="update-note" role="status">
      <MendedBowl small />
      <p><b>BOWL is being updated</b>Your game goes on from here in a moment.</p>
    </div>
  );
  return connected ? null : <div className="conn-banner" role="status">Connection lost. Reconnecting…</div>;
}
