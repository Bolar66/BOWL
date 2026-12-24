import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import Icon from '../Icon';
import KeyHint from '../KeyHint';
import { apiAsset } from '../../config';
import { TOUCH, useMedia } from '../../hooks/useMedia';
import { useNumberKeys } from '../../hooks/useNumberKeys';
import FlagImage from './FlagImage';
import { needsArticle } from './needsArticle';
import RevealStrip from './RevealStrip';
import TimerBar from './TimerBar';
import TouchKeyboard from './TouchKeyboard';
import { NAME_MAX_LENGTH, typeKey } from './typeKey';
import type { AnswerMark, FlagQuestion, FlagReveal, HintState } from './types';

// The correct option and the own wrong one also get a mark, so that they do not depend on the colour alone
function OptionMark({ state }: { state: string }) {
  if (state !== 'correct' && state !== 'wrong') return null;
  return <Icon name={state === 'correct' ? 'check' : 'cross'} size={20} className="option-mark" />;
}

// The question and its reveal. The reveal is shown in the same view: the correct option in lime, the own
// wrong one in red.
export default function FlagQuestionView({ question, reveal, myUserId, marks, answered, myAnswer, hint, hintsLeft, paused, onAnswer, onHint }: {
  question: FlagQuestion;
  reveal: FlagReveal | null;
  myUserId?: number;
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
  const view = useRef<HTMLDivElement>(null);
  const touch = useMedia(TOUCH);
  const shown = reveal && reveal.index === question.index ? reveal : null;
  const locked = answered || !!shown || paused;
  const removed = hint?.index === question.index ? hint.removed ?? [] : [];
  const letters = hint?.index === question.index ? hint.letters : undefined;
  const mine = shown?.results.find(r => r.userId === myUserId);
  const named = question.kind === 'choice' || question.kind === 'neighbours';
  const hasOptions = named || question.kind === 'flagChoice';

  // The field is focused as soon as the question is drawn, so typing can start at once. On a touch screen the
  // game has its own keyboard, and inputMode="none" keeps the keyboard of the phone closed; a keyboard that
  // is attached to a tablet still works.
  useLayoutEffect(() => {
    if (question.kind === 'write') input.current?.focus({ preventScroll: true });
    // The button that had the focus was removed with the previous question: a keyboard user goes on from the
    // start of this one
    else if (document.activeElement === document.body) view.current?.focus({ preventScroll: true });
  }, [question.index, question.kind]);

  // Keys: 1–4 for the options, 1 and 2 for true or false. In a typed question the field gets the keys itself.
  const keyActions = question.kind === 'trueFalse'
    ? [() => onAnswer(true), () => onAnswer(false)]
    : hasOptions
      ? question.options!.map((_, i) => (removed.includes(i) ? null : () => onAnswer(i)))
      : [];
  useNumberKeys(keyActions, !locked);

  const canFifty = hasOptions && hintsLeft > 0 && removed.length === 0 && !locked;
  const canLetters = question.kind === 'write' && hintsLeft > 0 && !letters && !locked;

  // The colour of an option at the reveal
  const optionState = (i: number) => {
    if (removed.includes(i)) return 'removed';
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
    <div ref={view} tabIndex={-1} className={`flag-question kind-${question.kind} ${mine && (mine.correctness === 'wrong' || mine.correctness === 'none') ? 'shake' : ''} ${paused ? 'paused' : ''}`}>
      <TimerBar question={question} stopped={!!shown || paused} marks={marks} myUserId={myUserId} nextInMs={shown?.nextInMs} />

      {question.kind === 'flagChoice' ? (
        <>
          <p className="flag-prompt">Pick the flag: <b>{question.name}</b></p>
          <div className="flag-stage"><div className="flag-option-grid">
            {question.options!.map((o, i) => (
              <button
                key={i}
                className={`flag-option-img ${optionState(i)}`}
                disabled={locked || removed.includes(i)}
                onClick={() => onAnswer(i)}
                aria-label={`Flag ${i + 1}`}
                aria-keyshortcuts={String(i + 1)}
              >
                <img src={apiAsset(o.image)} alt="" draggable={false} />
                <OptionMark state={optionState(i)} />
                <KeyHint k={i + 1} />
              </button>
            ))}
          </div></div>
        </>
      ) : (
        <>
          <div className="flag-stage"><FlagImage src={apiAsset(question.image!)} question={question} done={locked} /></div>
          {/* The same place shows the question and, at the reveal, the correct answer, so nothing jumps */}
          <div className="flag-prompt-slot" aria-live="polite">
            {shown ? (
              <motion.p key="name" className={`flag-correct-name ${shown.name.length > 22 ? 'long' : ''}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>{shown.name}</motion.p>
            ) : letters ? (
              <p className="flag-letters"><span className="sr-only">Hint: </span>{letters}</p>
            ) : question.kind === 'trueFalse' ? (
              <p className="flag-prompt">Is this the flag of {needsArticle(question.name!) && 'the '}<b>{question.name}</b>?</p>
            ) : question.kind === 'neighbours' ? (
              <p className="flag-prompt">{question.options![0]!.label!.includes(' & ') ? 'Which are its neighbours by land?' : 'Which is its neighbour by land?'}</p>
            ) : (
              <p className="flag-prompt">{question.kind === 'choice' ? 'Which country’s flag is this?' : touch && answered ? 'Answer locked in' : 'Type the name of the country'}</p>
            )}
          </div>
        </>
      )}

      {named && (
        <div className="flag-options">
          {question.options!.map((o, i) => (
            <button key={i} className={`flag-option ${optionState(i)}`} disabled={locked || removed.includes(i)} onClick={() => onAnswer(i)} aria-keyshortcuts={String(i + 1)}>
              <span>{o.label!.split(' & ').map((name, n) => <Fragment key={name}>{n > 0 && <span className="sr-only"> and </span>}<span className="flag-option-name">{name}</span></Fragment>)}</span>
              <OptionMark state={optionState(i)} />
              <KeyHint k={i + 1} />
            </button>
          ))}
        </div>
      )}

      {question.kind === 'trueFalse' && (
        <div className="flag-options two">
          <button className={`flag-option yes ${boolState(true)}`} disabled={locked} onClick={() => onAnswer(true)} aria-keyshortcuts="1"><span>True</span><OptionMark state={boolState(true)} /><KeyHint k={1} /></button>
          <button className={`flag-option no ${boolState(false)}`} disabled={locked} onClick={() => onAnswer(false)} aria-keyshortcuts="2"><span>False</span><OptionMark state={boolState(false)} /><KeyHint k={2} /></button>
        </div>
      )}

      {question.kind === 'write' && (
        <form className={`flag-write ${touch ? 'touch' : ''}`} onSubmit={(e) => { e.preventDefault(); if (!locked && text.trim()) onAnswer(text.trim()); }}>
          <input
            ref={input}
            className={`input ${shown ? `result-${mine?.correctness ?? 'none'}` : ''}`}
            placeholder="Name of the country"
            maxLength={NAME_MAX_LENGTH}
            inputMode={touch ? 'none' : 'text'}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            value={answered && typeof myAnswer === 'string' ? myAnswer : text}
            readOnly={locked}
            aria-readonly={locked}
            onChange={(e) => setText(e.target.value)}
            aria-label="Name of the country"
          />
          {/* Pressing the button does not take the focus from the field. The button keeps its place at the
              reveal, so that the field does not change size. */}
          {!touch ? (
            <button className="btn btn-primary" type="submit" disabled={locked || !text.trim()} onPointerDown={(e) => e.preventDefault()}>Answer</button>
          ) : shown ? (
            <div className="flag-keys-result"><RevealStrip reveal={shown} mine={mine} /></div>
          ) : (
            <TouchKeyboard
              disabled={locked}
              canSubmit={!locked && !!text.trim()}
              hintsLeft={canLetters ? hintsLeft : null}
              onKey={(key) => setText(t => typeKey(t, key))}
              onErase={() => setText(t => t.slice(0, -1))}
              onHint={() => onHint('letters')}
            />
          )}
        </form>
      )}

      {question.kind === 'write' && touch ? null : shown ? (
        <RevealStrip reveal={shown} mine={mine} />
      ) : (
        <div className="flag-foot">
          {answered ? (
            <p className="flag-note">Answer locked in</p>
          ) : canFifty || canLetters ? (
            <button className="btn btn-secondary btn-sm" onClick={() => onHint(canFifty ? 'fifty' : 'letters')}>
              <Icon name="bulb" />{canFifty ? 'Remove two wrong ones' : 'Show the first letter'}
              <span className="hint-count">{hintsLeft}<span className="sr-only"> hints left</span></span>
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
