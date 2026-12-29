import { COLOURS, type Colour, type Sign } from '../../../../shared/lastCard';
import { GLAZE, SIGN_ICONS } from '../../cards/glaze';
import './CardFace.css';

const Shape = ({ colour, x, y, size }: { colour: Colour; x: number; y: number; size: number }) => (
  <path d={GLAZE[colour].shape} transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})`} />
);
const SignOf = ({ sign, y = 70, size = 62 }: { sign: Sign; y?: number; size?: number }) => (SIGN_ICONS[sign]
  ? <path className="lc-line" d={SIGN_ICONS[sign]} transform={`translate(${50 - size * 0.4} ${y - size * 0.4}) scale(${(size * 0.8) / 24})`} />
  : <text x="50" y={y} fontSize={sign.startsWith('+') ? size * 0.8 : size}>{sign}</text>);

// A card of Last Card outside the table: in the guide, and on the posters. Without a sign it shows its back.
export default function CardFace({ colour = null, sign }: { colour?: Colour | null; sign?: Sign }) {
  const glaze = colour && GLAZE[colour];
  return (
    <svg className="lc-card" viewBox="0 0 100 140" aria-hidden="true">
      <rect className="lc-paper" width="100" height="140" rx="13" />
      <rect x="5" y="5" width="90" height="130" rx="9.5" fill={glaze ? glaze.light : '#191C14'} />
      {glaze && colour && sign ? (
        <>
          <path d="M5 78c26 14 64 14 90 0v47.5a9.5 9.5 0 0 1-9.5 9.5h-71A9.5 9.5 0 0 1 5 125.5Z" fill={glaze.mid} />
          <SignOf sign={sign} />
          <Shape colour={colour} x={18} y={20} size={17} />
          <Shape colour={colour} x={82} y={120} size={17} />
        </>
      ) : sign ? (
        <>
          {COLOURS.map((each, i) => (
            <g key={each} transform={`translate(${i % 2 ? 51.5 : 12.5} ${i > 1 ? 71.5 : 23.5})`}>
              <rect width="36" height="45" rx="7.5" fill={GLAZE[each].light} />
              <Shape colour={each} x={18} y={22.5} size={17} />
            </g>
          ))}
          {sign === '+4' && <><circle cx="50" cy="70" r="22" fill="#191C14" /><SignOf sign="+4" size={40} /></>}
        </>
      ) : (
        <g fill="#F3F5EA"><path d="M24 66h52c0 17-11 27-26 27S24 83 24 66Zm15 29h22v5H39Z" /><path fill="#D4FF3A" d="m38 46 14 4-4 13-14-4Zm26-2a9 9 0 1 1 0 18 9 9 0 0 1 0-18Z" /></g>
      )}
    </svg>
  );
}

// The sign of a skip, and the two arrows of a changed direction, as lines
const TURN = 'M4.5 13.5a7.7 7.7 0 0 1 13.3-6.8M19.5 10.5a7.7 7.7 0 0 1-13.3 6.8M18.6 2.8v4.4h-4.4M5.4 21.2v-4.4h4.4';
export const SignIcon = ({ sign }: { sign: 'skip' | 'turn' }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={sign === 'turn' ? TURN : SIGN_ICONS.skip} /></svg>;

// The name of a colour with its shape, on the colour itself
export const ColourTag = ({ colour }: { colour: Colour }) => (
  <><svg viewBox="0 0 24 24" aria-hidden="true"><path d={GLAZE[colour].shape} /></svg>{GLAZE[colour].name}</>
);
