import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import type { Socket } from 'socket.io-client';
import { standingsOf, type OwnCards } from '../../../shared/holdem';
import type { HoldemClientEvents, UntypedEvents } from '../../../shared/socketEvents';
import CardRoomPage from '../components/cards/CardRoomPage';
import HoldemGuide, { HoldemRules } from '../components/holdem/HoldemGuide';
import HoldemHelp from '../components/holdem/HoldemHelp';
import HoldemLobby from '../components/holdem/HoldemLobby';
import HoldemOver from '../components/holdem/HoldemOver';
import HoldemTable, { type HoldemActions } from '../components/holdem/HoldemTable';
import { playHoldem } from '../components/holdem/sounds';
import type { HoldemRoomInfo } from '../components/holdem/types';
import { headingOf } from '../components/holdem/words';
import { seenOnce } from '../constants/seenOnce';
import { useCardRoom, type CardGame } from '../hooks/useCardRoom';
import './FiftyTwo.css';
import './Holdem.css';

const GAME: CardGame<HoldemRoomInfo, OwnCards> = { namespace: '/holdem', prefix: 'he', play: playHoldem };
const GUIDE = seenOnce('bowl-holdem-guide');

// A room of Texas hold'em
export default function Holdem() {
  const roomCode = (useParams().roomCode ?? '').toUpperCase();
  const live = useCardRoom<Socket<UntypedEvents, HoldemClientEvents>, HoldemRoomInfo, OwnCards>(roomCode, GAME);
  const { socket } = live;
  const actions = useMemo((): HoldemActions => ({
    fold: () => { socket?.emit('he:fold'); },
    call: () => { socket?.emit('he:call'); },
    raise: to => { socket?.emit('he:raise', { to }); },
    back: () => { socket?.emit('he:back'); },
  }), [socket]);
  return (
    <CardRoomPage
      title="Texas Hold’em" path="/holdem" prefix="he" art="holdem" guideSeen={GUIDE} roomCode={roomCode} live={live}
      Lobby={HoldemLobby} Over={HoldemOver} Guide={HoldemGuide} rules={() => <HoldemRules />}
      help={(room, myId, onClose) => <HoldemHelp room={room} myId={myId} onClose={onClose} />} helpLabel="Hands and words"
      awayText="While you’re away, the game checks when it is free and folds when it is not. You can come back with the same room code."
      heading={headingOf} isMyTurn={({ game }, myId) => game?.turn === myId}
      won={({ game }, myId) => !!game && standingsOf(game.scores, game.out).some(({ userId, place }) => userId === myId && place === 1)}
      table={props => <HoldemTable {...props} actions={actions} />}
    />
  );
}
