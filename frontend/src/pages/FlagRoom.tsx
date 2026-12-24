import { useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { MAX_PLAYERS } from '../../../shared/flags';
import { motion } from 'framer-motion';
import BowlArt from '../components/BowlArt';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import PlayerBowl from '../components/PlayerBowl';
import RoomInvite from '../components/RoomInvite';
import RoomTools from '../components/RoomTools';
import { useAuth } from '../context/AuthContext';
import { createLiveRoom } from '../api/liveRooms';
import { AuthError } from '../api/request';
import ChatSheet from '../components/ChatSheet';
import PauseMenu from '../components/PauseMenu';
import AudioSettingsSheet from '../components/AudioSettings';
import FlagCountdown from '../components/flags/FlagCountdown';
import FlagGameOverView from '../components/flags/FlagGameOverView';
import FlagPlayerChips from '../components/flags/FlagPlayerChips';
import FlagQuestionView from '../components/flags/FlagQuestionView';
import FlagRevealView from '../components/flags/FlagRevealView';
import FlagRules from '../components/flags/FlagRules';
import FlagSettingsPanel from '../components/flags/FlagSettingsPanel';
import { usePageTitle } from '../hooks/usePageTitle';
import { useFlagRoom } from '../hooks/useFlagRoom';
import { useWakeLock } from '../hooks/useWakeLock';
import { useInviteOnArrival } from '../hooks/useInviteOnArrival';
import { LEVEL_BY_VALUE } from '../constants/flags';
import './Lobby.css';
import './Room.css';
import './Flags.css';

// The room of the flag quiz: lobby and settings, questions and reveals, pause and final result (solo and
// multiplayer)
export default function FlagRoom() {
  const { roomCode } = useParams();
  const { token, user, logout } = useAuth();
  const navigate = useNavigate();
  const {
    room, phase, solo, isHost, paused, iAmReady, connected, rejected, chat,
    question, myAnswer, hint, hintsLeft, reveal, over, streak, marks, myResults, startingAt,
    changeSettings, start, answer, sendChat, askHint, replay, backToSettings, pause, toggleReady, canGoOn, goOnWithout,
  } = useFlagRoom(roomCode);
  const [audioOpen, setAudioOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [practiceError, setPracticeError] = useState('');
  const openingPractice = useRef(false);
  usePageTitle('Flag Quiz');
  useInviteOnArrival(roomCode, !!room);
  useWakeLock(phase === 'question' || phase === 'reveal' || phase === 'starting');

  const me = room?.players.find(p => p.userId === user?.id);
  const connectedCount = room?.players.filter(p => p.connected).length ?? 0;
  const memberIds = useMemo(() => room?.players.map(p => p.userId) ?? [], [room?.players]);

  async function practice(codes: string[]) {
    if (!token || openingPractice.current) return;
    openingPractice.current = true;
    setPracticeError('');
    try {
      const code = await createLiveRoom('flags', token, { solo: true, practice: codes });
      navigate(`/flag-quiz/${code}`);
    } catch (err) {
      if (err instanceof AuthError) logout();
      else setPracticeError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      openingPractice.current = false;
    }
  }

  function leave() {
    navigate('/flag-quiz');
  }

  if (rejected) {
    return (
      <div className="room-page">
        <main className="room-center">
          <div className="card rejected">
            <BowlArt pieces="flags" />
            <h1>Can’t join room {roomCode}</h1>
            <p className="muted">{rejected}</p>
            <button className="btn btn-primary btn-block" onClick={leave}>Back to Flag Quiz</button>
          </div>
        </main>
      </div>
    );
  }

  const inGame = phase === 'question' || phase === 'reveal' || phase === 'starting';
  const shownIndex = question?.index ?? reveal?.index ?? 0;

  const total = question?.total ?? room?.settings.count ?? 0;
  const host = room?.players.find(p => p.userId === room.hostId);
  const hostName = host?.username ?? 'the host';
  const asking = (phase === 'question' && !!question) || (phase === 'reveal' && !!reveal);

  return (
    <div className={`room-page flag-room ${asking ? 'asking' : ''} ${solo ? 'solo' : ''}`}>
      <header className="room-topbar">
        {inGame ? (
          <button className="icon-btn" onClick={pause} aria-label={solo ? 'Pause' : 'Pause for everyone'} title={solo ? 'Pause' : 'Pause for everyone'}><Icon name="pause" size={22} /></button>
        ) : (
          <button className="icon-btn" onClick={leave} aria-label="Leave" title="Leave"><Icon name="back" size={22} /></button>
        )}
        <div className="room-topbar-center">
          {asking ? (
            <span className="topbar-score">
              <motion.b key={me?.score ?? 0} initial={{ scale: 1.3 }} animate={{ scale: 1 }} transition={{ duration: 0.35 }}>
                {(me?.score ?? 0).toLocaleString('en-GB')}
              </motion.b>
              <span>points</span>
              {streak >= 2 && <motion.span key={streak} className="topbar-streak" initial={{ scale: 0 }} animate={{ scale: 1 }}><Icon name="flame" size={16} />{streak}</motion.span>}
            </span>
          ) : (
            <span className="topbar-round">{room?.practice ? 'Practice' : 'Flag Quiz'}</span>
          )}
        </div>
        <RoomTools onOpenChat={solo ? undefined : chat.open} unread={chat.unread} onOpenAudio={() => setAudioOpen(true)} />
      </header>

      {asking && (
        <div className="progress-dots" role="img" aria-label={`Flag ${shownIndex + 1}/${total}`}>
          {Array.from({ length: total }, (_, i) => <i key={i} className={`${myResults[i] ?? ''} ${i === shownIndex ? 'current' : ''}`} />)}
        </div>
      )}

      {!connected && <div className="conn-banner" role="status">Connection lost. Reconnecting…</div>}
      {(practiceError || chat.notice) && <div className="alert alert-danger room-alert" role="alert">{practiceError || chat.notice}</div>}

      {!room ? (
        <p className="muted center-text">Connecting…</p>
      ) : phase === 'lobby' ? (
        room.practice ? <p className="muted center-text">Starting practice…</p> : (
          <main className={`room-lobby ${solo ? 'solo-lobby' : ''}`}>
            {solo ? (
              <div className="solo-intro">
                <h1 className="page-title">Play solo</h1>
                <BowlArt pieces="flags" />
              </div>
            ) : (
              <div className="lobby-people">
                <h1 className="sr-only">Flag Quiz</h1>
                <RoomInvite roomCode={room.roomCode} path={`/flag-quiz/${room.roomCode}`} message="Come and play Flag Quiz!" memberIds={memberIds} />
                <PlayerBowl
                  players={room.players.map(p => ({ ...p, away: !p.connected }))}
                  capacity={MAX_PLAYERS}
                  hostId={room.hostId}
                  myUserId={user?.id}
                  bubbles={chat.bubbles}
                />
              </div>
            )}
            <div className="lobby-setup">
              <FlagSettingsPanel settings={room.settings} editable={isHost} solo={solo} hostName={hostName} onChange={changeSettings} onRules={() => setRulesOpen(true)} />
              <div className="lobby-cta">
                {isHost ? (
                  <button className="btn btn-primary btn-block btn-lg" onClick={start}>
                    {solo ? 'Start' : `Start the game (${connectedCount} ${connectedCount === 1 ? 'player' : 'players'})`}
                  </button>
                ) : (
                  <p className="waiting-host"><span className="dot-pulse" /> Waiting for {hostName} to start the game</p>
                )}
              </div>
            </div>
          </main>
        )
      ) : (
        <main className="flag-main">
          {/* The results have a heading of their own */}
          {phase !== 'over' && <h1 className="sr-only">Flag Quiz</h1>}
          {phase === 'starting' && startingAt && (
            <FlagCountdown
              startingAt={startingAt}
              caption={room.practice
                ? <><Icon name="book" />Practice, {room.practice} {room.practice === 1 ? 'flag' : 'flags'}</>
                : <><Icon name={LEVEL_BY_VALUE[room.settings.level].icon} />{LEVEL_BY_VALUE[room.settings.level].label}, {room.settings.count} flags</>}
            />
          )}

          {(phase === 'question' || phase === 'reveal') && question && (
            <FlagQuestionView
              key={question.index}
              question={question}
              reveal={phase === 'reveal' ? reveal : null}
              myUserId={user?.id}
              marks={marks}
              answered={myAnswer?.index === question.index}
              myAnswer={myAnswer?.index === question.index ? myAnswer.value : null}
              hint={hint}
              hintsLeft={hintsLeft}
              paused={paused}
              onAnswer={answer}
              onHint={(type) => askHint(question.index, type)}
            />
          )}

          {phase === 'reveal' && reveal && !question && <FlagRevealView reveal={reveal} myUserId={user?.id} />}

          {asking && !solo && (
            <FlagPlayerChips players={room.players} myUserId={user?.id} bubbles={chat.bubbles} results={phase === 'reveal' ? reveal?.results ?? null : null} />
          )}

          {phase === 'over' && over && (
            <FlagGameOverView
              over={over}
              players={room.players}
              myUserId={user?.id}
              isHost={isHost}
              hostName={hostName}
              onReplay={replay}
              onSettings={backToSettings}
              onPractice={practice}
              onExit={leave}
            />
          )}
        </main>
      )}

      <PauseMenu
        visible={paused && !audioOpen && !chat.isOpen}
        iAmReady={iAmReady}
        waitingFor={room?.paused ? room.players.filter(p => p.connected && !room.paused!.ready.includes(p.userId)).map(p => (p.userId === user?.id ? 'you' : p.username)) : []}
        pausedByName={solo ? null : room?.paused?.byName ?? null}
        pausedByMe={!solo && room?.paused?.byName === user?.username}
        rules={<FlagRules />}
        showChat={!solo}
        resumeNote={solo ? 'The clock has stopped and will go on from where it was.' : 'The clock has stopped for everyone and will go on from where it was.'}
        exitText={solo ? 'The game ends, and the result is not saved.' : 'The others go on without you. Your points stay in the result, and you can come back with the same room code.'}
        onToggleReady={toggleReady}
        onGoOn={canGoOn ? goOnWithout : undefined}
        onOpenAudio={() => setAudioOpen(true)}
        onOpenChat={chat.open}
        unread={chat.unread}
        lastMessage={chat.lastMessage}
        onExit={leave}
      />

      <Modal open={rulesOpen} label="Rules" onBackdrop={() => setRulesOpen(false)}>
        <h2 className="sheet-title">How scoring works</h2>
        <FlagRules />
        <button className="btn btn-secondary btn-block" onClick={() => setRulesOpen(false)}>Close</button>
      </Modal>
      <AudioSettingsSheet open={audioOpen} onClose={() => setAudioOpen(false)} />
      <ChatSheet open={chat.isOpen} messages={chat.messages} myUserId={user?.id} onSend={sendChat} onClose={chat.close} />
    </div>
  );
}
