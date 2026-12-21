import { useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import KeyHint from '../KeyHint';
import { apiAsset } from '../../config';
import { useNumberKeys } from '../../hooks/useNumberKeys';
import FlagImage from './FlagImage';
import RevealStrip from './RevealStrip';
import TimerBar from './TimerBar';
import type { AnswerMark, FlagPlayer, FlagQuestion, FlagReveal, HintState } from './types';

// Kysymys ja sen paljastus. Paljastus näytetään samassa näkymässä: oikea vaihtoehto vihreänä, oma väärä punaisena
export default function FlagQuestionView({ question, reveal, myUserId, players, marks, answered, myAnswer, hint, hintsLeft, paused, onAnswer, onHint }: {
  question: FlagQuestion;
  reveal: FlagReveal | null;
  myUserId?: number;
  players: FlagPlayer[];
  marks: AnswerMark[];
  answered: boolean;
  myAnswer: string | number | boolean | null;
  hint: HintState | null;
  hintsLeft: number;
  paused: boolean;
  onAnswer: (value: string | number | boolean) => void;
  onHint: (type: 'letters' | 'fifty') => void;
}) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const shown = reveal && reveal.index === question.index ? reveal : null;
  const locked = answered || !!shown || paused;
  const removed = hint?.index === question.index ? hint.removed ?? [] : [];
  const letters = hint?.index === question.index ? hint.letters : undefined;
  const mine = shown?.results.find(r => r.userId === myUserId);

  // Näppäimistö mobiilissa: kenttä kohdistetaan heti, kun kysymys on piirretty (layout-efekti ajetaan samassa
  // vaiheessa, jossa edellinen kenttä poistuu). Jos näppäimistö oli jo auki edellisestä kirjoitustehtävästä,
  // se pysyy auki; iPhone ei avaa näppäimistöä ilman napautusta, joten kenttää ei koskaan poisteta käytöstä
  // vastaamisen jälkeen vaan se lukitaan readOnly-tilaan, jolloin näppäimistö ei sulkeudu välillä.
  useLayoutEffect(() => {
    if (question.kind === 'write') input.current?.focus({ preventScroll: true });
  }, [question.index, question.kind]);

  // Näppäimet: 1–4 vaihtoehdot, totta/tarua 1 ja 2. Kirjoitustehtävässä kenttä saa näppäimet itse.
  const keyActions = question.kind === 'trueFalse'
    ? [() => onAnswer(true), () => onAnswer(false)]
    : question.kind === 'choice' || question.kind === 'flagChoice'
      ? question.options!.map((_, i) => (removed.includes(i) ? null : () => onAnswer(i)))
      : [];
  useNumberKeys(keyActions, !locked);

  const canFifty = (question.kind === 'choice' || question.kind === 'flagChoice') && hintsLeft > 0 && removed.length === 0 && !locked;
  const canLetters = question.kind === 'write' && hintsLeft > 0 && !letters && !locked;

  // Vaihtoehdon väri paljastuksessa
  const optionState = (i: number) => {
    if (!shown) return myAnswer === i ? 'picked' : '';
    if (i === shown.correctOption) return 'correct';
    if (myAnswer === i) return 'wrong';
    return 'faded';
  };
  const boolState = (value: boolean) => {
    if (!shown) return myAnswer === value ? 'picked' : '';
    if (value === shown.truth) return 'correct';
    if (myAnswer === value) return 'wrong';
    return 'faded';
  };

  return (
    <div className={`flag-question kind-${question.kind} ${mine && (mine.correctness === 'wrong' || mine.correctness === 'none') ? 'shake' : ''} ${paused ? 'paused' : ''}`}>
      <TimerBar question={question} stopped={!!shown || paused} marks={marks} myUserId={myUserId} nextInMs={shown?.nextInMs} />

      {question.kind === 'flagChoice' ? (
        <>
          <p className="flag-prompt">Valitse lippu: <b>{question.name}</b></p>
          <div className="flag-option-grid">
            {question.options!.map((o, i) => (
              <button
                key={i}
                className={`flag-option-img ${optionState(i)}`}
                disabled={locked || removed.includes(i)}
                onClick={() => onAnswer(i)}
                aria-label={`Lippu ${i + 1}`}
                aria-keyshortcuts={String(i + 1)}
              >
                <img src={apiAsset(o.image)} alt="" draggable={false} />
                <KeyHint k={i + 1} />
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <FlagImage src={apiAsset(question.image!)} question={question} done={locked} verdict={mine ? (mine.correctness === 'full' ? 'correct' : mine.correctness === 'half' ? 'half' : 'wrong') : undefined} />
          {/* Sama paikka näyttää kysymyksen ja paljastuksessa oikean vastauksen, joten mikään ei hyppää */}
          <div className="flag-prompt-slot" aria-live="polite">
            {shown ? (
              <motion.p key="name" className="flag-correct-name" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>{shown.name}</motion.p>
            ) : question.kind === 'trueFalse' ? (
              <p className="flag-prompt">Onko tämä lippu <b>{question.name}</b>?</p>
            ) : (
              <p className="flag-prompt">{question.kind === 'choice' ? 'Minkä maan lippu?' : 'Kirjoita maan nimi'}</p>
            )}
          </div>
        </>
      )}

      {question.kind === 'choice' && (
        <div className="flag-options">
          {question.options!.map((o, i) => (
            <button key={i} className={`flag-option ${optionState(i)}`} disabled={locked || removed.includes(i)} onClick={() => onAnswer(i)} aria-keyshortcuts={String(i + 1)}>
              {o.label}
              <KeyHint k={i + 1} />
            </button>
          ))}
        </div>
      )}

      {question.kind === 'trueFalse' && (
        <div className="flag-options two">
          <button className={`flag-option yes ${boolState(true)}`} disabled={locked} onClick={() => onAnswer(true)} aria-keyshortcuts="1">Totta<KeyHint k={1} /></button>
          <button className={`flag-option no ${boolState(false)}`} disabled={locked} onClick={() => onAnswer(false)} aria-keyshortcuts="2">Tarua<KeyHint k={2} /></button>
        </div>
      )}

      {question.kind === 'write' && (
        <form className="flag-write" onSubmit={(e) => { e.preventDefault(); if (!locked && text.trim()) onAnswer(text.trim()); }}>
          {letters && !shown && <p className="flag-letters" aria-label="Vinkki">{letters}</p>}
          <input
            ref={input}
            className={`input ${shown ? `result-${mine?.correctness ?? 'none'}` : ''}`}
            placeholder="Maan nimi"
            maxLength={60}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            value={answered && typeof myAnswer === 'string' ? myAnswer : text}
            readOnly={locked}
            aria-readonly={locked}
            onChange={(e) => setText(e.target.value)}
            aria-label="Maan nimi"
          />
          {/* Napin painallus ei vie kohdistusta kentästä, joten näppäimistö ei sulkeudu */}
          {!shown && <button className="btn btn-primary" type="submit" disabled={locked || !text.trim()} onPointerDown={(e) => e.preventDefault()}>Vastaa</button>}
        </form>
      )}

      {shown ? (
        <RevealStrip reveal={shown} mine={mine} myUserId={myUserId} players={players} />
      ) : (
        <div className="flag-hint-row">
          {answered ? (
            <span className="faint">Vastaus lukittu</span>
          ) : canFifty ? (
            <button className="btn btn-ghost btn-sm" onClick={() => onHint('fifty')}>💡 50/50 <span className="faint">({hintsLeft})</span></button>
          ) : canLetters ? (
            <button className="btn btn-ghost btn-sm" onClick={() => onHint('letters')}>💡 Alkukirjain <span className="faint">({hintsLeft})</span></button>
          ) : null}
        </div>
      )}
    </div>
  );
}
