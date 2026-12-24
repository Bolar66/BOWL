import { playersOf, sideOf, type Side } from '../../../../shared/knockout';
import Avatar from '../Avatar';
import KeyHint from '../KeyHint';
import PickButtons from '../PickButtons';
import RoundProclamation from '../RoundProclamation';
import { useNumberKeys } from '../../hooks/useNumberKeys';
import { stageOfMatch } from './words';
import type { Proclamation } from '../../constants/proclamation';
import { playerIn, type CupPlayer, type CupRoom } from './types';

// What a watcher says most often, one tap away
const CHEERS = ['👏', '🔥', '😂', '🤯', '😭', '🍿'];

// Who goes through? Two cards in the place of the hands
function GuessButtons({ players, chosen, disabled, onGuess }: { players: CupPlayer[]; chosen: Side | null; disabled: boolean; onGuess: (side: Side) => void }) {
  useNumberKeys([() => onGuess(0), () => onGuess(1)], !disabled);
  return (
    <div className="picks picks-2" role="group" aria-label="Who goes through?">
      {players.map((p, i) => (
        <button
          key={p.userId} className={`pick guess ${chosen === i ? 'picked' : chosen !== null ? 'dimmed' : ''}`}
          onClick={() => { if (!disabled) onGuess(i as Side); }} aria-disabled={disabled} aria-pressed={chosen === i} aria-keyshortcuts={String(i + 1)}
        >
          <Avatar player={p} size={52} />
          <span className="pick-label">{p.username}</span>
          <KeyHint k={i + 1} />
        </button>
      ))}
    </div>
  );
}

// Under the bracket or the table: the hands, the guess or the cheers, and the result of the round
export default function CupDock({ room, myId, left, proclamation, onPick, onGuess, onCheer }: {
  room: CupRoom; myId: number; left: number | null; proclamation: Proclamation | null;
  onPick: (symbol: string) => void; onGuess: (side: Side) => void; onCheer: (emote: string) => void;
}) {
  const { phase, cup, settings, paused } = room;
  const { mode, wins } = settings;
  if (phase === 'draw' || cup.match === null) return <div className="pick-dock" />;
  const players = playersOf(cup.bracket, cup.match).map(id => playerIn(room, id));
  const mySide = sideOf(cup.bracket, cup.match, myId);
  const cheers = (
    <div className="ko-cheers" role="group" aria-label="Cheer">
      {CHEERS.map(e => <button key={e} className="emote-btn" onClick={() => onCheer(e)} aria-label={`Send ${e}`}>{e}</button>)}
    </div>
  );

  let content;
  if (phase === 'shown') content = proclamation && <RoundProclamation {...proclamation} />;
  else if (phase === 'break') {
    content = mySide === null
      ? <GuessButtons players={players} chosen={room.myGuess} disabled={!!paused} onGuess={onGuess} />
      : <RoundProclamation eyebrow={stageOfMatch(cup.match)} names={['You’re up!']} sub={`Against ${players[1 - mySide]!.username}, first to ${wins}`} tone="won" />;
  } else if (mySide === null) content = cheers;
  else content = <PickButtons mode={mode} onPick={onPick} disabled={room.myPick !== null || !!paused || left === null} pickedSymbol={room.myPick} />;
  return <div className={`pick-dock ${mode === 'extended' && mySide !== null ? 'extended' : ''}`}>{content}</div>;
}
