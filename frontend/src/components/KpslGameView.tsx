import GameTable, { type TablePlayer } from './GameTable';
import NextRound from './NextRound';
import PickButtons from './PickButtons';
import RoundProclamation from './RoundProclamation';
import { roundProclamation } from '../constants/proclamation';
import { useLanded } from '../constants/reveal';
import { roundStatus } from '../constants/roundStatus';
import { explainWin } from '../constants/symbols';
import type { KpslRoom } from '../hooks/useKpslRoom';

// The game view of rock-paper-scissors: the table, the status line and the pick buttons
export default function KpslGameView({ room, myUserId }: { room: KpslRoom; myUserId: number | undefined }) {
  const { revealResults, winners, isDraw, countdown, roundNumber, hasPicked, paused, pickCount } = room;
  const isReveal = revealResults !== null;
  const landed = useLanded(isReveal);
  const winnerSet = isReveal && !isDraw ? new Set(winners) : new Set<string>();

  const players: TablePlayer[] = room.players.map(p => ({
    userId: p.userId,
    username: p.username,
    avatarEmoji: p.avatarEmoji,
    avatarColor: p.avatarColor,
    avatarImage: p.avatarImage,
    puppet: p.puppet,
    hearts: room.hearts.find(h => h.username === p.username)?.hearts ?? 3,
    // The new point is added when the winning hand hits the table, not before
    wins: (room.wins.find(w => w.username === p.username)?.wins ?? 0) - (winnerSet.has(p.username) && !landed ? 1 : 0),
    isMe: p.userId === myUserId,
    isBot: p.isBot,
    isConnected: p.isConnected,
    hasPicked: !isReveal && (pickCount?.pickedNames.includes(p.username) ?? false),
    isDnf: room.dnfPlayers.includes(p.username),
    outOfDecider: room.decider.length > 0 && !room.decider.includes(p.username),
    isWinner: winnerSet.has(p.username),
    streak: room.streaks[p.username] ?? 0,
    matchWins: room.matchWins[p.userId] ?? 0,
    leaf: room.leafWinners.has(p.userId),
    bubble: room.chat.bubbles[p.userId] ?? null,
    revealedSymbol: (revealResults ?? room.drawHands)?.find(r => r.username === p.username)?.symbol ?? null,
  }));

  let explanation: string | null = null;
  if (revealResults && !isDraw && winners.length > 0) {
    const winningSymbol = revealResults.find(r => winners.includes(r.username))?.symbol ?? null;
    const losingSymbols = revealResults.filter(r => !winners.includes(r.username) && r.symbol).map(r => r.symbol!);
    explanation = explainWin(winningSymbol, losingSymbols);
  }
  const proclamation = landed && room.showWinnerBanner ? roundProclamation(winners, isDraw, room.myName, explanation) : null;

  const status = roundStatus({
    paused,
    waitingFor: room.waitingFor,
    retryMessage: room.retryMessage,
    isReveal,
    iAmDnf: room.iAmDnf,
    outOfDecider: room.decider.length > 0 && !room.decider.includes(room.myName),
    hasPicked,
    pickCount,
    playerCount: room.players.length,
    roundRunning: roundNumber !== null && countdown !== null,
  });

  // The next round starts by itself in the fast speed, unless this round decided the game
  const decided = room.nextDecider.length === 0 && room.wins.some(w => w.wins >= room.winsRequired);
  const nextRoundSoon = isReveal && !decided && !room.gameOver && !room.readyCheckActive && room.settings.speed === 'fast';

  return (
    <main className="game">
      <h1 className="sr-only">Rock Paper Scissors</h1>
      <GameTable
        players={players}
        winsRequired={room.winsRequired}
        countdown={countdown}
        endsAt={paused ? null : room.endsAt}
        totalMs={room.totalMs}
        paused={paused}
        isRevealPhase={isReveal}
        landed={landed}
        isDraw={isDraw}
        drawNotice={room.drawNotice}
      />

      <div className={`status-line ${status.kind}`} aria-live="polite">
        {status.text ?? (nextRoundSoon ? <NextRound seconds={room.settings.roundGap} deciding={landed && room.nextDecider.length > 0} /> : '\u00a0')}
      </div>

      <div className={`pick-dock ${room.mode}`}>
        {/* During the reveal the result is announced in the place of the buttons */}
        {isReveal ? proclamation && <RoundProclamation {...proclamation} /> : !room.iAmDnf && roundNumber !== null && (
          <PickButtons mode={room.mode} onPick={room.pick} disabled={hasPicked || paused || countdown === null} pickedSymbol={room.pickedSymbol} />
        )}
      </div>
    </main>
  );
}
