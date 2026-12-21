import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Avatar from '../Avatar';
import { apiAsset } from '../../config';
import { RESULT_ICON } from './resultIcons';
import { shareText } from './shareText';
import type { FlagOver } from './types';

// The end of the game: results, a fact about a flag, sharing and practice on missed flags
export default function FlagGameOverView({ over, myUserId, isHost, solo, onReplay, onSettings, onPractice, onExit }: {
  over: FlagOver; myUserId?: number; isHost: boolean; solo: boolean;
  onReplay: () => void; onSettings: () => void; onPractice: (codes: string[]) => void; onExit: () => void;
}) {
  const [showSummary, setShowSummary] = useState(false);
  const [copied, setCopied] = useState(false);
  const me = over.standings.find(s => s.userId === myUserId);
  const winner = over.standings[0];
  const missed = over.summary.filter(q => q.results.find(r => r.userId === myUserId)?.correctness !== 'full').map(q => q.code);

  async function share() {
    const text = shareText(over, myUserId);
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) { await navigator.share({ text }); return; }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* sharing was cancelled */ }
  }

  return (
    <motion.div className="flag-over" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <div className="flag-over-head">
        <span className="flag-over-trophy" aria-hidden="true">{over.practice ? '📚' : solo ? (over.newRecord ? '🏆' : '🎯') : me?.placement === 1 ? '🏆' : '🏁'}</span>
        <h1>{solo || over.practice ? `${me?.score ?? 0} pistettä` : winner?.userId === myUserId ? 'Voitit!' : `${winner?.username} voitti`}</h1>
        <p className="muted">{over.practice ? 'Harjoitus' : over.levelLabel} · {over.count} lippua{me ? ` · ${me.correct} oikein` : ''}</p>
        {solo && over.newRecord && <span className="record-badge">Uusi ennätys!</span>}
        {solo && !over.newRecord && !over.practice && over.previousBest !== null && <span className="faint">Ennätyksesi: {over.previousBest}</span>}
      </div>

      {!solo && !over.practice && (
        <ol className="standings flag-standings">
          {over.standings.map(s => (
            <li key={s.userId} className={`${s.placement === 1 ? 'first' : ''} ${s.userId === myUserId ? 'me' : ''}`}>
              <span className="standing-rank">{['🥇', '🥈', '🥉'][s.placement - 1] ?? `${s.placement}.`}</span>
              <Avatar player={{ userId: s.userId, username: s.username, avatarEmoji: s.avatarEmoji, avatarColor: s.avatarColor, avatarImage: s.avatarImage }} size={32} />
              <span className="standing-name">{s.userId === myUserId ? 'Sinä' : s.username}</span>
              <span className="faint">{s.correct} ✓</span>
              <b className="standing-wins">{s.score}</b>
            </li>
          ))}
        </ol>
      )}

      {over.fact && (
        <section className="card flag-fact">
          <img src={apiAsset(over.fact.image)} alt={over.fact.name} draggable={false} />
          <div>
            <p className="eyebrow">Tiesitkö? · {over.fact.name}</p>
            <p>{over.fact.text}</p>
          </div>
        </section>
      )}

      <div className="over-tools">
        <button className="btn btn-secondary" onClick={share}>{copied ? 'Kopioitu ✓' : '📤 Jaa tulos'}</button>
        {missed.length > 0 && <button className="btn btn-secondary" onClick={() => onPractice(missed)}>📚 Harjoittele virheet ({missed.length})</button>}
      </div>

      <button className="btn btn-ghost btn-block" onClick={() => setShowSummary(s => !s)} aria-expanded={showSummary}>
        {showSummary ? 'Piilota liput' : 'Näytä kaikki liput'}
      </button>
      <AnimatePresence initial={false}>
        {showSummary && (
          <motion.ul className="flag-summary" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {over.summary.map(q => {
              const result = q.results.find(r => r.userId === myUserId);
              const correctCount = q.results.filter(r => r.correctness === 'full').length;
              return (
                <li key={q.index}>
                  <img src={apiAsset(q.image)} alt="" draggable={false} />
                  <span className="summary-name">
                    {q.name}
                    {result?.label && result.correctness !== 'full' && <span className="faint"> · vastasit {result.label}</span>}
                  </span>
                  {!solo && <span className="faint">{correctCount}/{q.results.length}</span>}
                  <span className={`flag-result-icon ${result?.correctness ?? 'none'}`}>{RESULT_ICON[result?.correctness ?? 'none']}</span>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>

      <div className="sheet-actions">
        {isHost ? (
          <>
            <button className="btn btn-primary btn-block" onClick={onReplay}>Pelaa uudestaan</button>
            {!over.practice && <button className="btn btn-secondary btn-block" onClick={onSettings}>Muuta asetuksia</button>}
          </>
        ) : (
          <p className="faint waiting-host">Odotetaan, että host aloittaa uuden pelin…</p>
        )}
        <button className="btn btn-ghost btn-block" onClick={onExit}>Poistu</button>
      </div>
    </motion.div>
  );
}
