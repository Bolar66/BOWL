import { useId } from 'react';
import './BowlFace.css';

export type Mood = 'calm' | 'glad' | 'sad' | 'sly';

const MOUTH: Record<Mood, string> = { calm: 'M122 116q18 15 36 0', glad: 'M116 110q24 38 48 0Z', sad: 'M124 126q16-14 32 0', sly: 'M122 118q20 10 38-7' };
// How high the brows are, and how the left and the right one lean
const BROWS: Record<Mood, [number, number, number]> = { calm: [0, 0, 0], glad: [-5, -6, 6], sad: [0, 15, -15], sly: [1, 14, -4] };

// The bowl of the app as somebody to play with: the same face as in the TV studio, drawn flat
export default function BowlFace({ mood, className = '' }: { mood: Mood; className?: string }) {
  const id = useId();
  const [up, left, right] = BROWS[mood];
  return (
    <svg className={`bowl-face ${mood} ${className}`} viewBox="0 0 280 212" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2=".9" y2="1"><stop offset=".1" stopColor="#FBFCF6" /><stop offset=".55" stopColor="#E9ECDF" /><stop offset="1" stopColor="#B3B8A4" /></linearGradient>
      </defs>
      <ellipse className="face-shadow" cx="140" cy="203" rx="92" ry="9" />
      <g key={mood} className="face-body">
        <path d="M104 178h72l-5 20a8 8 0 0 1-8 6h-46a8 8 0 0 1-8-6Z" fill="#A3A895" />
        <path d="M4 40c3 74 56 146 104 146h64c48 0 101-72 104-146Z" fill={`url(#${id})`} />
        <ellipse cx="140" cy="38" rx="137" ry="25" fill="#F3F5EA" />
        <ellipse cx="140" cy="38" rx="125" ry="18.5" fill="#14170F" />
        <circle cx="86" cy="33" r="17" fill="#D4FF3A" />
        <rect x="112" y="6" width="34" height="34" rx="9" fill="#FBFCF6" transform="rotate(-14 129 23)" />
        <circle cx="121" cy="19" r="3.4" fill="#14170F" /><circle cx="137" cy="25" r="3.4" fill="#14170F" />
        <circle cx="178" cy="31" r="15" fill="none" stroke="#D4FF3A" strokeWidth="9" />
        <path d="M3 38a137 25 0 0 0 274 0l-12 0a125 18.5 0 0 1-250 0Z" fill="#F3F5EA" />
        <ellipse className="face-eye" cx="105" cy="92" rx="10.5" ry="15" fill="#14170F" /><ellipse className="face-eye" cx="175" cy="92" rx="10.5" ry="15" fill="#14170F" />
        <circle cx="109" cy="86" r="3.6" fill="#fff" /><circle cx="179" cy="86" r="3.6" fill="#fff" />
        {[left, right].map((lean, i) => (
          <rect key={i} className="face-brow" x={i ? 161 : 91} y="66" width="28" height="5.6" rx="2.8" fill="#14170F" style={{ transform: `translateY(${up}px) rotate(${lean}deg)` }} />
        ))}
        {mood !== 'sad' && [79, 201].map(x => <circle key={x} cx={x} cy="114" r="11" fill="#FFB2A3" />)}
        <path d={MOUTH[mood]} fill={mood === 'glad' ? '#FF6B5E' : 'none'} stroke="#14170F" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M140 186l-27-13v26Zm0 0l27-13v26Z" fill="#D4FF3A" /><circle cx="140" cy="186" r="7" fill="#A9CC2A" />
      </g>
    </svg>
  );
}
