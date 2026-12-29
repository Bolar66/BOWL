// The bowl that gives hints: a small ball beside the table. A tap opens its speech bubble (HintTip.tsx).
export default function CoachBall({ open, ready, onPress }: { open: boolean; ready: boolean; onPress: () => void }) {
  return (
    <button className={`he-coach ${ready ? 'ready' : ''} ${open ? 'talks' : ''}`} aria-expanded={open} aria-controls="he-tip" aria-label={open ? 'Hide the hint' : 'Ask the bowl for a hint'} onClick={onPress}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <radialGradient id="he-blue" cx=".36" cy=".24" r=".9"><stop offset="0" stopColor="#5B82F2" /><stop offset=".42" stopColor="#2449BC" /><stop offset="1" stopColor="#0E1F5E" /></radialGradient>
          <linearGradient id="he-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFE9B0" /><stop offset=".45" stopColor="#E8BC63" /><stop offset="1" stopColor="#A8752A" /></linearGradient>
          <radialGradient id="he-white" cx=".34" cy=".2" r="1"><stop offset="0" stopColor="#fff" /><stop offset=".6" stopColor="#F6F0E2" /><stop offset="1" stopColor="#CFC5B2" /></radialGradient>
        </defs>
        <circle cx="32" cy="32" r="30.5" fill="url(#he-blue)" stroke="url(#he-gold)" strokeWidth="3" />
        <g className="who">
          <circle cx="21" cy="23.5" r="5.6" fill="#D4FF3A" />
          <rect x="27" y="12.5" width="11" height="11" rx="2.8" fill="#F0A83C" transform="rotate(-10 32 18)" />
          <circle cx="43.5" cy="22.5" r="4.3" fill="none" stroke="#D4FF3A" strokeWidth="3.2" />
          <path d="M9.5 28h45c0 15.5-9.2 25.5-22.5 25.5S9.5 43.5 9.5 28Z" fill="url(#he-white)" />
          <rect x="7.8" y="25.8" width="48.4" height="4.4" rx="2.2" fill="url(#he-gold)" />
          <g className="eyes" fill="#12141F">
            <g><circle cx="24.4" cy="37" r="3.5" /><circle cx="25.5" cy="35.7" r="1.25" fill="#fff" /></g>
            <g><circle cx="39.6" cy="37" r="3.5" /><circle cx="40.7" cy="35.7" r="1.25" fill="#fff" /></g>
          </g>
          <g fill="#EB6060" opacity=".36"><ellipse cx="18.8" cy="41.5" rx="2.7" ry="1.9" /><ellipse cx="45.2" cy="41.5" rx="2.7" ry="1.9" /></g>
          <path className="smile" d="M28.3 42.3q3.7 3.7 7.4 0" fill="none" stroke="#12141F" strokeWidth="1.9" strokeLinecap="round" />
          <g className="mouth"><ellipse cx="32" cy="43.7" rx="4" ry="3.3" fill="#12141F" /><ellipse cx="32" cy="45.3" rx="2.3" ry="1.3" fill="#FF6B57" /></g>
        </g>
      </svg>
    </button>
  );
}
