// The rules of shuffleboard, for the lobby and the pause
export default function TableRules({ solo }: { solo: boolean }) {
  return (
    <ol className="table-rules">
      <li>Four weights each, in turn. Drag one sideways to place it. Flick it forward, or pull back, aim and let go.</li>
      <li>Only the side nearest the far end scores, for every weight ahead of the other side’s best.</li>
      <li>A weight must be wholly over a line. One that hangs over the end is worth 4.</li>
      <li>A weight in the gutter, or short of the first line at the far end, is out.</li>
      <li>
        The board is level but a little hollow, so weights drift towards the middle.
        <figure className="table-shape">
          <svg viewBox="0 0 300 62" role="img" aria-label="The board seen from the end: both sides are higher than the middle">
            <defs>
              <linearGradient id="table-wood" x2="0" y2="1"><stop stopColor="#F0C283" /><stop offset="1" stopColor="#B97F3F" /></linearGradient>
              <clipPath id="table-board"><path d="M34 10Q150 38 266 10V40Q150 60 34 40Z" /></clipPath>
            </defs>
            <path d="M4 4h12v54H4zM284 4h12v54h-12z" fill="#3B2415" />
            <path d="M16 50h18v8H16zM266 50h18v8h-18z" fill="#24331C" />
            <path d="M34 10Q150 38 266 10V40Q150 60 34 40Z" fill="url(#table-wood)" />
            <path clipPath="url(#table-board)" d="M53 0V62M72 0V62M92 0V62M111 0V62M130 0V62M150 0V62M170 0V62M189 0V62M208 0V62M228 0V62M247 0V62" stroke="#8A5A28" strokeWidth="1.2" opacity=".6" />
            <g transform="translate(62 14.5) rotate(11)"><rect x="-13" y="-9" width="26" height="9" rx="3" fill="#C9CCC4" /><rect x="-10" y="-13" width="20" height="5" rx="2.5" fill="#FF7A0F" /></g>
            <g transform="translate(238 14.5) rotate(-11)"><rect x="-13" y="-9" width="26" height="9" rx="3" fill="#C9CCC4" /><rect x="-10" y="-13" width="20" height="5" rx="2.5" fill="#1E86F5" /></g>
            <path className="table-drift" d="M86 12q17 4.5 35 5.5m-8-6.5 9 6.7-9.5 5.5M214 12q-17 4.5-35 5.5m8-6.5-9 6.7 9.5 5.5" fill="none" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <figcaption>The real dip is only a playing card deep.</figcaption>
        </figure>
      </li>
      <li>Spin bends the path, most of all at the end. Go round a weight with it.</li>
      <li>Whoever scores starts the next round. The other side gets the last weight.</li>
      {!solo && <li>You have 30 seconds for a throw. If they run out, Otto the bot throws for you.</li>}
      <li className="table-keys">On a keyboard the arrows aim and set the power, Shift and the arrows turn the path, and Enter throws.</li>
    </ol>
  );
}
