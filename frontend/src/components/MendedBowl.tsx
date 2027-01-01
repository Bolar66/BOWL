// The bowl of BOWL, cracked and mended with gold, as the Japanese do. The seams are drawn again and again.
const SEAMS = [['M56 52l-4 7 5 5-6 6 2 5-3 6.5', 2.1], ['M57 64l9 3 5 5', 1.6], ['M51 70l-9-2-5 3', 1.6]] as const;

export default function MendedBowl({ small = false }: { small?: boolean }) {
  return (
    <svg className={`mended-bowl ${small ? 'small' : ''}`} viewBox={small ? '6 48 84 44' : '0 0 96 96'} aria-hidden="true">
      {!small && (
        <>
          <circle className="ball" cx="31" cy="43" r="11" />
          <g transform="rotate(-14 51 34)">
            <rect className="clay" x="40" y="23" width="22" height="22" rx="5.5" />
            <circle className="dot" cx="46" cy="29" r="2.4" />
            <circle className="dot" cx="56" cy="39" r="2.4" />
          </g>
          <circle className="ring" cx="68" cy="45" r="8" />
        </>
      )}
      <path className="clay" d="M10 52H86A38 30 0 0 1 10 52Z" />
      <rect className="clay" x="35" y="83" width="26" height="6" rx="3" />
      {SEAMS.map(([d]) => <path key={d} className="crack" d={d} />)}
      {SEAMS.map(([d, wide]) => <path key={d} className="seam" pathLength="1" d={d} strokeWidth={small ? wide * 1.5 : wide} />)}
    </svg>
  );
}
