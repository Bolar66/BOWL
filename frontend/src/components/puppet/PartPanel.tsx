import { useEffect, useRef, type CSSProperties } from 'react';
import { CHOICES, COLORS, MOST, writeLook, type Look } from '../../../../shared/puppet';
import type { Workshop } from '../../puppet/workshop';
import { nameOf, type EditorPart } from './parts';

// The small pictures are drawn in this size, in CSS pixels
const PICTURE_PX = 92;

interface PartPanelProps {
  part: EditorPart;
  look: Look;
  workshop: Workshop | null;
  onChange: (change: Partial<Look>) => void;
  // While a slider moves
  onTry: (change: Partial<Look>) => void;
}

// The choices of one part of the puppet: sliders, pictures and colours
export default function PartPanel({ part: { name, view, part, sizes, dyes }, look, workshop, onChange, onTry }: PartPanelProps) {
  const pictures = useRef<HTMLDivElement>(null);
  const code = writeLook(look);

  // One picture at a time, so that taps are answered in between
  useEffect(() => {
    if (!part || !workshop) return;
    const places = pictures.current!.querySelectorAll('.puppet-pic');
    let next = 0;
    let timer: ReturnType<typeof setTimeout>;
    const draw = () => {
      const choice = CHOICES[part][next];
      if (!choice) return;
      places[next]!.replaceChildren(workshop.small({ ...look, [part]: choice }, view, PICTURE_PX));
      next += 1;
      timer = setTimeout(draw);
    };
    timer = setTimeout(draw);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the code is the look
  }, [part, view, workshop, code]);

  return (
    <>
      {sizes?.map(({ size, label, less, more }) => {
        const value = look[size];
        const percent = ((value + MOST) / (MOST * 2)) * 100;
        const said = value === 0 ? 'Medium' : `${value < 0 ? less : more} ${Math.abs(value)}`;
        const read = (input: HTMLInputElement) => ({ [size]: Number(input.value) });
        return (
          <label key={size} className="puppet-size">
            <span className="puppet-size-name">{label}</span>
            <input
              className="volume-slider" type="range" min={-MOST} max={MOST} step={1} value={value} aria-valuetext={said}
              style={{ '--fill': `${percent}%` } as CSSProperties}
              onChange={e => onTry(read(e.currentTarget))}
              onPointerUp={e => onChange(read(e.currentTarget))} onKeyUp={e => onChange(read(e.currentTarget))} onBlur={e => onChange(read(e.currentTarget))}
            />
            <span aria-hidden="true">{less}</span><span aria-hidden="true">{more}</span>
          </label>
        );
      })}

      {part && (
        <div ref={pictures} className="puppet-choices" role="group" aria-label={name}>
          {CHOICES[part].map(choice => (
            <button key={choice} type="button" className="puppet-choice" aria-pressed={look[part] === choice} onClick={() => onChange({ [part]: choice })}>
              <span className="puppet-pic" aria-hidden="true" />
              {nameOf(choice)}
            </button>
          ))}
        </div>
      )}

      {dyes?.map(({ dye, label }) => (
        <div key={dye} className="puppet-dyes" role="group" aria-label={`${name}: ${label}`}>
          <p aria-hidden="true">{label}</p>
          {COLORS[dye].map((color, i) => (
            <button
              key={color} type="button" className="puppet-dye" style={{ background: color }}
              aria-label={`Colour ${i + 1}`} aria-pressed={look[dye] === color} onClick={() => onChange({ [dye]: color })}
            />
          ))}
        </div>
      ))}
    </>
  );
}
