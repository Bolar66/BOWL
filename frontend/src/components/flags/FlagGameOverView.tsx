import { useState } from 'react';
import { apiAsset } from '../../config';
import BowlArt from '../BowlArt';
import Icon from '../Icon';
import Modal from '../Modal';
import ResultList from '../ResultList';
import { COMPACT, useMedia } from '../../hooks/useMedia';
import { overSummary } from './overSummary';
import ResultIcon from './ResultIcon';
import { shareText } from './shareText';
import type { FlagOver, FlagPlayer } from './types';

// The end of the game: results, a fact about a flag, sharing and practice on missed flags. The bowl is the
// trophy: it holds the flags the player recognised, and the winner rises from it.
export default function FlagGameOverView({ over, players, myUserId, isHost, hostName, onReplay, onSettings, onPractice, onExit }: {
  over: FlagOver; players: FlagPlayer[]; myUserId?: number; isHost: boolean; hostName: string;
  onReplay: () => void; onSettings: () => void; onPractice: (codes: string[]) => void; onExit: () => void;
}) {
  const [showSummary, setShowSummary] = useState(false);
  const [copied, setCopied] = useState(false);
  const compact = useMedia(COMPACT);
  const { title, winners, alone } = overSummary(over, myUserId);
  const me = over.standings.find(s => s.userId === myUserId);
  const left = (userId: number) => userId !== myUserId && !players.some(p => p.userId === userId && p.connected);
  const mine = (q: FlagOver['summary'][number]) => q.results.find(r => r.userId === myUserId);
  const missed = over.summary.filter(q => mine(q)?.correctness !== 'full').map(q => q.code);
  const recognised = over.summary.filter(q => mine(q)?.correctness === 'full').map(q => apiAsset(q.image));

  async function share() {
    const text = shareText(over, myUserId);
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) { await navigator.share({ text }); return; }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* sharing was cancelled */ }
  }

  const fact = over.fact && (
    <section className="flag-fact">
      <img src={apiAsset(over.fact.image)} alt="" draggable={false} />
      <div>
        <h2>{over.fact.name}</h2>
        {/* The name is already in the heading */}
        <p>{over.fact.text.replace(`${over.fact.name}: `, '')}</p>
      </div>
    </section>
  );
  const flags = (
    <ul className="flag-summary">
      {over.summary.map(q => {
        const result = mine(q);
        const correctCount = q.results.filter(r => r.correctness === 'full').length;
        return (
          <li key={q.index}>
            <img src={apiAsset(q.image)} alt="" draggable={false} />
            <span className="summary-name">
              {q.name}
              {result?.label && result.correctness !== 'full' && <span>You answered: {result.label}</span>}
            </span>
            {!alone && <span className="muted">{correctCount}/{q.results.length} knew it</span>}
            <ResultIcon result={result?.correctness ?? 'none'} />
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="flag-over">
      <section className="flag-over-head">
        <BowlArt pieces="flags" drop heroes={winners} flags={winners.length > 0 ? recognised.slice(0, 2) : recognised} />
        <h1>{title}</h1>
        {me && <p className="muted">{me.correct}/{over.count} flags right, {over.practice ? 'practice' : `level: ${over.levelLabel}`}</p>}
        {alone && over.newRecord && <span className="record-badge"><Icon name="trophy" />New record</span>}
        {alone && !over.newRecord && !over.practice && over.previousBest !== null && <p className="muted">Your record is {over.previousBest.toLocaleString('en-GB')}</p>}
      </section>

      {!alone && (
        <ResultList
          myUserId={myUserId}
          rows={over.standings.map(s => ({ player: s, place: s.placement, score: s.score, detail: `${s.correct} right`, left: left(s.userId) }))}
        />
      )}

      <div className="flag-over-actions">
        {isHost ? (
          <button className="btn btn-primary btn-block btn-lg" onClick={onReplay}>Play again</button>
        ) : (
          <p className="waiting-host"><span className="dot-pulse" /> Waiting for {hostName} to start a new game</p>
        )}
        {missed.length > 0 && (
          <button className="btn btn-secondary btn-block" onClick={() => onPractice(missed)}><Icon name="book" />Practise the ones you missed ({missed.length})</button>
        )}
        <div className="over-tools">
          <button className="btn btn-ghost" onClick={share}><Icon name={copied ? 'check' : 'share'} />{copied ? 'Copied' : 'Share result'}</button>
          {isHost && !over.practice && <button className="btn btn-ghost" onClick={onSettings}>Settings</button>}
          <button className="btn btn-ghost" onClick={onExit}>Leave</button>
        </div>
      </div>

      {compact ? (
        <button className="setup-open" onClick={() => setShowSummary(true)}>
          {over.fact && <img className="setup-flag" src={apiAsset(over.fact.image)} alt="" draggable={false} />}
          <span className="disclosure-text"><b>Flags of this game</b><span>{over.fact ? 'Answers and a flag fact' : 'What went right and what went wrong'}</span></span>
          <Icon name="next" />
        </button>
      ) : (
        <div className="flag-over-more">
          {fact}

          <button className="disclosure" onClick={() => setShowSummary(s => !s)} aria-expanded={showSummary}>
            <span className="disclosure-text"><b>Flags of this game</b><span>What went right and what went wrong</span></span>
            <Icon name="down" />
          </button>
          {showSummary && flags}
        </div>
      )}

      <Modal open={showSummary && compact} label="Flags of this game" onBackdrop={() => setShowSummary(false)}>
        <h2 className="sheet-title">Flags of this game</h2>
        {fact}
        {flags}
        <button className="btn btn-secondary btn-block" onClick={() => setShowSummary(false)}>Close</button>
      </Modal>
    </div>
  );
}
