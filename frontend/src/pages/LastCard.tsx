import { useParams } from 'react-router-dom';
import type { Socket } from 'socket.io-client';
import type { OwnCards } from '../../../shared/lastCard';
import type { LastCardClientEvents, UntypedEvents } from '../../../shared/socketEvents';
import CardRoomPage from '../components/cards/CardRoomPage';
import KitchenView from '../components/lastCard/KitchenView';
import LastCardGuide, { LastCardRules } from '../components/lastCard/LastCardGuide';
import LastCardLobby from '../components/lastCard/LastCardLobby';
import LastCardOver from '../components/lastCard/LastCardOver';
import { playLastCard } from '../components/lastCard/sounds';
import type { LastCardRoomInfo } from '../components/lastCard/types';
import { seenOnce } from '../constants/seenOnce';
import { useCardRoom, type CardGame } from '../hooks/useCardRoom';

const GAME: CardGame<LastCardRoomInfo, OwnCards> = { namespace: '/last-card', prefix: 'lc', play: playLastCard };
const GUIDE = seenOnce('bowl-last-card-guide');

// A room of Last Card
export default function LastCard() {
  const roomCode = (useParams().roomCode ?? '').toUpperCase();
  const live = useCardRoom<Socket<UntypedEvents, LastCardClientEvents>, LastCardRoomInfo, OwnCards>(roomCode, GAME);
  const { socket } = live;
  return (
    <CardRoomPage
      title="Last Card" path="/last-card" prefix="lc" art="last-card" guideSeen={GUIDE} roomCode={roomCode} live={live}
      Lobby={LastCardLobby} Over={LastCardOver} Guide={LastCardGuide} rules={room => <LastCardRules {...room.settings} />}
      heading={({ game, settings: { target } }, myId) => (target > 0
        ? { title: `Round ${game?.round ?? 1}`, text: `You have ${game?.scores[myId] ?? 0} of ${target} points` } : { title: 'Last Card', text: null })}
      isMyTurn={({ phase, game }, myId) => phase === 'play' && game?.turn === myId}
      won={({ game }, myId) => game?.result?.winner === myId}
      table={props => (
        <KitchenView
          {...props}
          actions={{
            throwCard: (card, colour, more) => { socket?.emit('lc:throw', more?.length ? { card, colour, more } : { card, colour }); },
            draw: () => { socket?.emit('lc:draw'); },
            keep: () => { socket?.emit('lc:keep'); },
            doubt: () => { socket?.emit('lc:doubt'); },
            say: () => { socket?.emit('lc:say'); },
            catchForgetter: () => { socket?.emit('lc:catch'); },
            back: () => { socket?.emit('lc:back'); },
          }}
        />
      )}
    />
  );
}
