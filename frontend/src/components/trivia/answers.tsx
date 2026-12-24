import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { AnswerValue, Stick } from '../../../../shared/trivia';
import { formatNumber } from '../../constants/trivia';
import { studioFx } from '../../studio/sound';
import type { Clock, TriviaQuestion } from './types';

// The answer panels of the six kinds of questions. Each one gives its answer once, and then shows it locked.

interface AnswerProps<T> {
  // The player's answer after it has been given
  locked: T | null;
  onAnswer: (value: T) => void;
}

// Sends an unfinished answer just before the time runs out, so that it is not lost because of a forgotten button
const LAST_MOMENT_MS = 120;
function useLastMoment(clock: Clock, paused: boolean, send: () => void) {
  const latest = useRef(send);
  useEffect(() => { latest.current = send; });
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => latest.current(), Math.max(0, clock.endsAt - performance.now() - LAST_MOMENT_MS));
    return () => clearTimeout(timer);
  }, [clock, paused]);
}

const delay = (i: number) => ({ '--i': i }) as CSSProperties;

function ChoiceAnswer({ options, locked, onAnswer }: AnswerProps<number> & { options: string[] }) {
  return (
    <div className="tv-grid">
      {options.map((option, i) => (
        <button key={i} className="tv-opt" style={delay(i)} aria-pressed={locked === i} disabled={locked !== null} onClick={() => onAnswer(i)}>{option}</button>
      ))}
    </div>
  );
}

function TrueFalseAnswer({ locked, onAnswer }: AnswerProps<boolean>) {
  return (
    <div className="tv-grid claim">
      {[true, false].map((value, i) => (
        <button key={i} className="tv-opt" style={delay(i)} aria-pressed={locked === value} disabled={locked !== null} onClick={() => onAnswer(value)}>{value ? 'True' : 'False'}</button>
      ))}
    </div>
  );
}

// The right ones out of six
function PickAnswer({ options, locked, onAnswer, clock, paused }: AnswerProps<number[]> & { options: string[]; clock: Clock; paused: boolean }) {
  const [picked, setPicked] = useState<number[]>(locked ?? []);
  const send = () => { if (locked === null && picked.length > 0) onAnswer(picked); };
  useLastMoment(clock, paused, send);
  const toggle = (i: number) => {
    studioFx.pop();
    setPicked(picked.includes(i) ? picked.filter(p => p !== i) : [...picked, i]);
  };
  return (
    <>
      <div className="tv-grid">
        {options.map((option, i) => (
          <button key={i} className="tv-opt" style={delay(i)} aria-pressed={picked.includes(i)} disabled={locked !== null} onClick={() => toggle(i)}>{option}</button>
        ))}
      </div>
      <button className="tv-go" disabled={locked !== null || picked.length === 0} onClick={send}>Lock it in</button>
    </>
  );
}

// Four things in order: each tap gives the next place, and a tap on a chosen one takes it and the later ones back
function OrderAnswer({ options, ends, locked, onAnswer }: AnswerProps<number[]> & { options: string[]; ends: [string, string] }) {
  const [order, setOrder] = useState<number[]>(locked ?? []);
  const full = order.length === options.length;
  const tap = (i: number) => {
    const at = order.indexOf(i);
    studioFx.pop();
    const next = at < 0 ? [...order, i] : order.slice(0, at);
    // The last place is the only one left
    const rest = options.map((_, n) => n).filter(n => !next.includes(n));
    setOrder(at < 0 && rest.length === 1 ? [...next, rest[0]!] : next);
  };
  return (
    <>
      <p className="tv-hint">Tap from the <b>{ends[0]}</b> to the <b>{ends[1]}</b>.</p>
      <div className="tv-grid order">
        {options.map((option, i) => {
          const place = order.indexOf(i) + 1;
          return (
            <button key={i} className="tv-opt" style={delay(i)} aria-pressed={place > 0} aria-label={place ? `${option}, number ${place}` : option} disabled={locked !== null} onClick={() => tap(i)}>
              <i className="tv-place">{place || ''}</i><span>{option}</span>
            </button>
          );
        })}
      </div>
      <button className="tv-go" disabled={locked !== null || !full} onClick={() => onAnswer(order)}>Lock it in</button>
    </>
  );
}

// A guess on the measuring stick: dragged, nudged with the buttons or moved with the arrow keys
export function StickAnswer({ stick, label, locked, onAnswer, clock, paused }: AnswerProps<number> & { stick: Stick; label: string; clock: Clock; paused: boolean }) {
  const { min, max, step } = stick;
  const round = (v: number) => Number(Math.min(max, Math.max(min, min + Math.round((v - min) / step) * step)).toFixed(3));
  const middle = round(min + (max - min) / 2);
  const [value, setValue] = useState(locked ?? middle);
  const [touched, setTouched] = useState(false);
  const change = (v: number) => {
    if (locked !== null) return;
    setTouched(true);
    setValue(round(v));
  };
  const send = () => { if (locked === null) onAnswer(value); };
  useLastMoment(clock, paused, () => { if (touched) send(); });

  const place = (v: number) => 4 + ((v - min) / (max - min)) * 92;
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    change(min + (((box.bottom - e.clientY) / box.height - 0.04) / 0.92) * (max - min));
  };
  // Bigger steps for a long stick
  const page = Math.max(step, round(min + (max - min) / 20) - min);
  const keys: Record<string, number> = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: page, PageDown: -page };
  const onKeyDown = (e: KeyboardEvent) => {
    const by = keys[e.key];
    if (!by) return;
    e.preventDefault();
    change(value + by);
  };
  const text = formatNumber(value, stick);
  return (
    <>
      <div className="tv-measure">
        <output className={`tv-guess ${text.length > 8 ? 'long' : ''}`} aria-hidden="true">{text}</output>
        <div
          className="tv-stick" role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={text}
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }}
          onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e); }}
          onKeyDown={onKeyDown}
        >
          {[max, middle, min].map(v => <b key={v} style={{ bottom: `${place(v)}%` }}>{formatNumber(v, { year: stick.year })}</b>)}
          <i style={{ bottom: `${place(value)}%` }} />
        </div>
        <div className="tv-fine">
          <button aria-label="A little more" disabled={locked !== null} onClick={() => change(value + step)}>+</button>
          <button aria-label="A little less" disabled={locked !== null} onClick={() => change(value - step)}>−</button>
        </div>
      </div>
      <button className="tv-go" disabled={locked !== null} onClick={send}>Lock it in</button>
    </>
  );
}

function Clues({ clues }: { clues: string[] }) {
  return (
    <ol className="tv-clues" aria-live="polite">
      {[0, 1, 2].map(i => <li key={i} className={clues[i] ? 'open' : ''}>{clues[i] ?? <span>Clue {i + 1}</span>}</li>)}
    </ol>
  );
}

export function QuestionAnswer({ question, myAnswer, onAnswer, paused }: {
  question: Pick<TriviaQuestion, 'kind' | 'options' | 'stick' | 'ends' | 'clues'> & { clock: Clock }; myAnswer: AnswerValue | null; onAnswer: (value: AnswerValue) => void; paused: boolean;
}) {
  const { kind, options, clock } = question;
  if (kind === 'trueFalse') return <TrueFalseAnswer locked={myAnswer as boolean | null} onAnswer={onAnswer} />;
  if (kind === 'number') return <StickAnswer stick={question.stick!} label="Your guess" locked={myAnswer as number | null} onAnswer={onAnswer} clock={clock} paused={paused} />;
  if (kind === 'pick') return <PickAnswer options={options!} locked={myAnswer as number[] | null} onAnswer={onAnswer} clock={clock} paused={paused} />;
  if (kind === 'order') return <OrderAnswer options={options!} ends={question.ends!} locked={myAnswer as number[] | null} onAnswer={onAnswer} />;
  return (
    <>
      {kind === 'clues' && <Clues clues={question.clues!} />}
      <ChoiceAnswer options={options!} locked={myAnswer as number | null} onAnswer={onAnswer} />
    </>
  );
}
