import { useEffect, useState, type ComponentProps, type ComponentType, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Socket } from 'socket.io-client';
import AudioSettingsSheet from '../AudioSettings';
import BowlArt from '../BowlArt';
import type { BubbleData } from '../ChatBubble';
import ChatSheet from '../ChatSheet';
import Confetti from '../Confetti';
import ConnectionNotice from '../ConnectionNotice';
import Icon from '../Icon';
import PauseMenu from '../PauseMenu';
import RoomTools from '../RoomTools';
import { setMusicMuffled } from '../../constants/audioEngine';
import { prepareSounds, setMusic } from '../../constants/music';
import type { seenOnce } from '../../constants/seenOnce';
import { sfx } from '../../constants/sound';
import { useAuth } from '../../context/AuthContext';
import type { LiveCardRoom } from '../../hooks/useCardRoom';
import { useGoOn } from '../../hooks/useGoOn';
import { usePageTitle } from '../../hooks/usePageTitle';
import { useRoomChat } from '../../hooks/useRoomChat';
import { useSecondsLeft } from '../../hooks/useSecondsLeft';
import { useWakeLock } from '../../hooks/useWakeLock';
import type { OverProps } from './CardOver';
import type { LobbyProps } from './CardLobby';
import type { CardRoomInfo, OnDevice } from './types';
import '../../pages/Lobby.css';
import '../../pages/Room.css';
import '../../pages/Flags.css';
import '../../pages/Shuffleboard.css';
import '../../pages/LastCard.css';

// What the table of every card game gets from the page
export interface TableProps<Live extends { room: unknown; fresh: unknown; recent: unknown }> {
  room: NonNullable<Live['room']>; fresh: Live['fresh']; recent: Live['recent'];
  myId: number;
  // False in the lobby: the kitchen waits out of sight
  playing: boolean;
  connected: boolean;
  // Seconds before the present turn ends
  left: number | null;
  bubbles: Record<number, BubbleData>;
  top: ReactNode;
  // The results, when they are shown
  over: ReactNode;
  // The device cannot show the kitchen
  onFail: () => void;
}

// A room of a card game: the lobby, the kitchen table, the pause and the results. Each game gives its own parts.
export default function CardRoomPage<Client extends Socket, Info extends CardRoomInfo, Own>({
  title, path, prefix, art, guideSeen, roomCode, live, table, Lobby, Over, Guide, rules, help, helpLabel = 'Hands and tricks', awayText = 'The game plays your cards while you’re away. You can come back with the same room code.', heading, isMyTurn, won,
}: {
  title: string; path: string; prefix: 'lc' | 'ft' | 'he'; art: ComponentProps<typeof BowlArt>['pieces'];
  guideSeen: ReturnType<typeof seenOnce>;
  roomCode: string;
  live: LiveCardRoom<Client, Info, Own>;
  table: (props: TableProps<LiveCardRoom<Client, Info, Own>>) => ReactNode;
  Lobby: ComponentType<LobbyProps<OnDevice<Info, Own>, Info['settings']>>;
  Over: ComponentType<OverProps<OnDevice<Info, Own>>>;
  Guide: ComponentType<{ open: boolean; onClose: () => void }>;
  rules: (room: OnDevice<Info, Own>) => ReactNode;
  // A quick look at the rules on the table, while the game goes on
  help?: (room: OnDevice<Info, Own>, myId: number, onClose: () => void) => ReactNode;
  helpLabel?: string;
  // What happens to the cards of somebody who leaves in the middle of a game
  awayText?: string;
  // The two lines on the top of the screen during a game
  heading: (room: OnDevice<Info, Own>, myId: number) => { title: string; text: string | null };
  isMyTurn: (room: OnDevice<Info, Own>, myId: number) => boolean;
  won: (room: OnDevice<Info, Own>, myId: number) => boolean;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { room, history, rejected, connected } = live;
  // The names of the messages are the same in every card game, after the prefix
  const socket = live.socket as Socket | null;
  const send = (name: string, data?: object) => { if (data) socket?.emit(`${prefix}:${name}`, data); else socket?.emit(`${prefix}:${name}`); };
  const chat = useRoomChat(socket, user?.id);
  const { setHistory } = chat;
  const [audioOpen, setAudioOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  // The guide opens by itself in the first lobby, and closes if the game starts meanwhile
  const [guideOpen, setGuideOpen] = useState(() => !guideSeen.seen());
  const [helpOpen, setHelpOpen] = useState(false);
  usePageTitle(title);

  useEffect(() => { if (history) setHistory(history); }, [history, setHistory]);

  const phase = room?.phase ?? 'lobby';
  const playing = phase !== 'lobby';
  const running = playing && phase !== 'over';
  const paused = !!room?.paused;
  const canGoOn = useGoOn(room?.paused ?? null);
  const left = useSecondsLeft(room?.endsAt ?? null);
  const myId = user?.id ?? 0;
  const helping = helpOpen && running && !paused;
  useWakeLock(running);

  useEffect(() => { prepareSounds({ music: false }); }, []);
  useEffect(() => { setMusic('menu'); }, []);
  useEffect(() => {
    setMusicMuffled(paused);
    return () => setMusicMuffled(false);
  }, [paused]);
  useEffect(() => {
    if (!helping) return;
    const close = (event: Event) => {
      // The own cards and the buttons can be used beside the help, but a press on the table closes it
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : event.target instanceof HTMLCanvasElement) setHelpOpen(false);
    };
    window.addEventListener('keydown', close);
    window.addEventListener('pointerdown', close);
    return () => { window.removeEventListener('keydown', close); window.removeEventListener('pointerdown', close); };
  }, [helping]);
  // Ticking in the last seconds of the own turn
  const ticking = room && left !== null && left >= 1 && left <= 3 && isMyTurn(room, myId) ? left : null;
  useEffect(() => { if (ticking !== null) sfx.tick(ticking === 1); }, [ticking]);

  const leave = () => navigate(path);
  if (rejected || broken) {
    return (
      <div className="room-page">
        <main className="room-center">
          <div className="card rejected">
            <BowlArt pieces={art} />
            <h1>{broken ? 'The table can’t be shown' : `Can’t join room ${roomCode}`}</h1>
            <p className="muted">{broken ? 'This game needs 3D graphics, and this browser didn’t get them. Close other tabs and open the game again, or try another browser.' : rejected}</p>
            <button className="btn btn-primary btn-block" onClick={leave}>Back to {title}</button>
          </div>
        </main>
      </div>
    );
  }

  const solo = !!room?.solo;
  const isHost = room?.hostId === user?.id;
  const iAmReady = !!room?.paused?.ready.includes(myId);
  const start = () => send('start', {});
  const head = running && room ? heading(room, myId) : { title, text: null };
  const topbar = (
    <header className="room-topbar">
      <div className="lc-topbar-left">
        <button className="icon-btn" onClick={running ? () => send('pause') : leave} aria-label={running ? (solo ? 'Pause' : 'Pause for everyone') : 'Leave the room'} title={running ? 'Pause' : 'Leave the room'}>
          <Icon name={running ? 'pause' : 'back'} size={22} />
        </button>
        {help && running && (
          <button className="icon-btn" onClick={() => setHelpOpen(open => !open)} aria-label={helpLabel} aria-expanded={helping} title={helpLabel}>
            <Icon name="help" size={22} />
          </button>
        )}
      </div>
      <div className="room-topbar-center">
        <span className="topbar-round">{head.title}</span>
        {head.text && <span className="topbar-sub">{head.text}</span>}
      </div>
      <RoomTools onOpenChat={solo ? undefined : chat.open} unread={chat.unread} onOpenAudio={() => setAudioOpen(true)} />
    </header>
  );

  return (
    <div className={`room-page lc-room ${playing ? 'playing' : ''}`}>
      {room && table({
        room, fresh: live.fresh, recent: live.recent, myId, playing, connected, left, bubbles: chat.bubbles, top: playing && <>{topbar}{helping && help?.(room, myId, () => setHelpOpen(false))}</>, onFail: () => setBroken(true),
        over: phase === 'over' && <Over room={room} myId={user?.id} isHost={isHost} onReplay={start} onLobby={() => send('toLobby')} onExit={leave} />,
      })}
      {!playing && topbar}

      <ConnectionNotice connected={connected} stopped={room?.paused?.byRestart} />
      {chat.notice && <div className="alert alert-danger room-alert" role="alert">{chat.notice}</div>}

      {!room ? <p className="muted center-text">Connecting…</p> : phase === 'lobby' && (
        <Lobby
          room={room} myId={user?.id} bubbles={chat.bubbles} onStart={start} onRules={() => setGuideOpen(true)}
          onSettings={settings => send('settings', { settings })} onAddBot={() => send('addBot')} onRemoveBot={userId => send('removeBot', { userId })}
        />
      )}
      {phase === 'over' && room && won(room, myId) && <Confetti />}

      <PauseMenu
        visible={paused && !room?.paused?.byRestart && !audioOpen && !chat.isOpen}
        iAmReady={iAmReady}
        waitingFor={room?.paused ? room.players.filter(p => !p.isBot && p.connected && !room.paused!.ready.includes(p.userId)).map(p => (p.userId === myId ? 'you' : p.username)) : []}
        pausedByName={solo ? null : room?.paused?.byName ?? null}
        pausedByMe={!solo && room?.paused?.byName === user?.username}
        rules={room && rules(room)}
        showChat={!solo}
        resumeNote="The cards stay where they are, and the clock has stopped."
        exitText={solo ? 'The game ends, and the result is not saved.' : awayText}
        onToggleReady={() => send('ready', { ready: !iAmReady })}
        onGoOn={canGoOn ? () => send('goOn') : undefined}
        onOpenAudio={() => setAudioOpen(true)}
        onOpenChat={chat.open}
        unread={chat.unread}
        lastMessage={chat.lastMessage}
        onExit={leave}
      />
      <Guide open={guideOpen && phase === 'lobby' && !!room} onClose={() => { guideSeen.mark(); setGuideOpen(false); }} />
      <AudioSettingsSheet open={audioOpen} onClose={() => setAudioOpen(false)} />
      <ChatSheet open={chat.isOpen} messages={chat.messages} myUserId={user?.id} onSend={message => socket?.emit('chat:send', message)} onClose={chat.close} />
    </div>
  );
}
