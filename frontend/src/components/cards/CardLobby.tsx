import type { ReactNode } from 'react';
import type { BubbleData } from '../ChatBubble';
import PlayerBowl from '../PlayerBowl';
import RoomInvite from '../RoomInvite';
import type { CardRoomInfo } from './types';

export interface LobbyProps<Room, Settings> {
  room: Room; myId: number | undefined; bubbles: Record<number, BubbleData>;
  onSettings: (settings: Partial<Settings>) => void; onStart: () => void; onAddBot: () => void; onRemoveBot: (userId: number) => void; onRules: () => void;
}

// The waiting room of a card game. children is the part that each game has of its own: the settings, or what the hands are worth.
export default function CardLobby({ room, myId, bubbles, onStart, onAddBot, onRemoveBot, title, path, limits, own, children }: Omit<LobbyProps<CardRoomInfo, object>, 'onSettings' | 'onRules'> & {
  title: string; path: string; limits: { min: number; max: number }; children: ReactNode;
  // What each player chooses only for themself
  own?: ReactNode;
}) {
  const { players, hostId, solo } = room;
  const isHost = hostId === myId;
  const hostName = players.find(p => p.userId === hostId)?.username ?? 'the host';
  const missing = limits.min - players.length;
  // The bowl shows one free place more than there are players, so that six places do not crowd it from the start
  const places = Math.min(limits.max, Math.max(4, players.length + 1));
  return (
    <main className={`room-lobby lc-lobby ${solo ? 'solo' : ''}`}>
      <div className="lobby-people">
        {solo ? <h1 className="page-title">Play solo</h1> : (
          <>
            <h1 className="sr-only">{title}</h1>
            <RoomInvite roomCode={room.roomCode} path={`${path}/${room.roomCode}`} message={`Come and play ${title}!`} memberIds={players.map(p => p.userId)} />
          </>
        )}
        <PlayerBowl
          players={players.map(p => ({ ...p, away: !p.connected }))} capacity={places} hostId={solo ? undefined : hostId} myUserId={myId} bubbles={bubbles} matchWins={room.wins} showFree
          onAddBot={isHost ? onAddBot : undefined} onRemoveBot={isHost ? onRemoveBot : undefined}
        />
      </div>
      <div className="lobby-setup">
        <section className={`card lobby-section ${isHost ? '' : 'readonly'}`}>{children}</section>
        {own && <section className="card lobby-section lc-own-choice">{own}</section>}
        <div className="lobby-cta">
          {isHost ? (
            <button className="btn btn-primary btn-block btn-lg" onClick={onStart} disabled={missing > 0}>
              {missing > 0 ? 'Add a bot or invite a friend' : 'Deal the cards'}
            </button>
          ) : (
            <p className="waiting-host"><span className="dot-pulse" /> Waiting for {hostName} to deal the cards</p>
          )}
        </div>
      </div>
    </main>
  );
}
