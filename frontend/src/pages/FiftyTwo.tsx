import { useParams } from 'react-router-dom';
import type { Socket } from 'socket.io-client';
import { standingsOf, type OwnHand } from '../../../shared/fiftyTwo';
import type { FiftyTwoClientEvents, UntypedEvents } from '../../../shared/socketEvents';
import CardRoomPage from '../components/cards/CardRoomPage';
import FiftyTwoGuide, { FiftyTwoRules } from '../components/fiftyTwo/FiftyTwoGuide';
import FiftyTwoHelp from '../components/fiftyTwo/FiftyTwoHelp';
import FiftyTwoLobby from '../components/fiftyTwo/FiftyTwoLobby';
import FiftyTwoOver from '../components/fiftyTwo/FiftyTwoOver';
import FiftyTwoTable from '../components/fiftyTwo/FiftyTwoTable';
import { playFiftyTwo } from '../components/fiftyTwo/sounds';
import type { FiftyTwoRoomInfo } from '../components/fiftyTwo/types';
import { headingOf, taskOf } from '../components/fiftyTwo/words';
import { seenOnce } from '../constants/seenOnce';
import { useCardRoom, type CardGame } from '../hooks/useCardRoom';
import './FiftyTwo.css';

const GAME: CardGame<FiftyTwoRoomInfo, OwnHand> = { namespace: '/fifty-two', prefix: 'ft', play: playFiftyTwo };
const GUIDE = seenOnce('bowl-fifty-two-guide');

// A room of 52
export default function FiftyTwo() {
  const roomCode = (useParams().roomCode ?? '').toUpperCase();
  const live = useCardRoom<Socket<UntypedEvents, FiftyTwoClientEvents>, FiftyTwoRoomInfo, OwnHand>(roomCode, GAME);
  const { socket } = live;
  return (
    <CardRoomPage
      title="52" path="/fifty-two" prefix="ft" art="fifty-two" guideSeen={GUIDE} roomCode={roomCode} live={live}
      Lobby={FiftyTwoLobby} Over={FiftyTwoOver} Guide={FiftyTwoGuide} rules={() => <FiftyTwoRules />}
      help={(room, myId, onClose) => <FiftyTwoHelp room={room} myId={myId} onClose={onClose} />}
      heading={headingOf} isMyTurn={(room, myId) => taskOf(room, myId) !== null}
      won={({ game }, myId) => !!game && standingsOf(game.scores, game.results).some(({ userId, place }) => userId === myId && place === 1)}
      table={props => (
        <FiftyTwoTable
          {...props}
          actions={{
            pick: cards => { socket?.emit('ft:pick', { cards }); },
            swap: cards => { socket?.emit('ft:swap', { cards }); },
            tell: aloud => { socket?.emit('ft:tell', { aloud }); },
            play: card => { socket?.emit('ft:play', { card }); },
            back: () => { socket?.emit('ft:back'); },
          }}
        />
      )}
    />
  );
}
