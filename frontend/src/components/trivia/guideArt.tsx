import type { CSSProperties } from 'react';
import { BOOSTS, CHIPS, SECRET_CHIPS, type Topic } from '../../../../shared/trivia';
import { HOT_POT, SHOW_NAME, TOPIC_INFO } from '../../constants/trivia';

// The pictures of the guide: the studio, its host, the balls of the topics and the podiums as flat drawings on a big
// screen of 340 × 200. They are decoration, because the text next to them tells the same.

const SMILE = 'M-13 27q13 15 26 0';

// The host is a bowl, 124 wide. The origin is in the middle of the rim. `eats` = the mouth is wide open.
function Host({ x, y, scale = 1, look = 0, eats = false }: { x: number; y: number; scale?: number; look?: number; eats?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      {[[-34, '#6BB8FF'], [-12, '#FFC94D'], [12, '#C79BFF'], [33, '#FF8A5C']].map(([at, color]) => <circle key={at} cx={at} cy={1} r="13" fill={String(color)} />)}
      <path d="M-34 72h68l7 20h-82z" fill="#171A12" /><ellipse cy="72" rx="34" ry="6" fill="#3A4130" />
      <path d="M-22 58h44l5 13h-54z" fill="#C3C8B4" />
      <path d="M-62 0h124a4 4 0 0 1 4 5C62 40 34 62 0 62S-62 40-66 5a4 4 0 0 1 4-5Z" fill="#F3F5EA" />
      <path d="M66 5C62 40 34 62 0 62c22-6 42-24 48-57z" fill="#D9DDCB" />
      <g fill="#FFB2A3"><circle cx="-35" cy="25" r="6" /><circle cx="35" cy="25" r="6" /></g>
      <g transform={`translate(${look} 0)`}>
        <g fill="#14170F"><ellipse cx="-20" cy="17" rx="6.500" ry="9" /><ellipse cx="20" cy="17" rx="6.500" ry="9" /></g>
        <g fill="#fff"><circle cx="-18" cy="13.500" r="2.300" /><circle cx="22" cy="13.500" r="2.300" /></g>
      </g>
      {eats
        ? <><ellipse cx="0" cy="40" rx="15" ry="13" fill="#14170F" /><path d="M-9 48q9-7 18 0-9 8-18 0Z" fill="#FF6B5E" /></>
        : <path d={SMILE} fill="none" stroke="#14170F" strokeWidth="4" strokeLinecap="round" />}
      <path d="M0 68l-17-8v16zM0 68l17-8v16z" fill="#D4FF3A" /><circle cy="68" r="4" fill="#A9CC2A" />
    </g>
  );
}

function Ball({ topic, x, y, pot, r = 24, order = 0 }: { topic: Topic; x: number; y: number; pot?: number; r?: number; order?: number }) {
  const hot = pot !== undefined && pot >= HOT_POT;
  const zoom = r / 17;
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="guide-ball" style={{ '--i': order } as CSSProperties}>
        <circle r={r} fill={hot ? '#D4FF3A' : '#F3F5EA'} />
        <path transform={`scale(${zoom}) translate(-12 -12)`} d={TOPIC_INFO[topic].path} fill="none" stroke="#14170F" strokeWidth={2 / zoom * 1.3} strokeLinecap="round" strokeLinejoin="round" />
        {pot !== undefined && (
          <g transform={`translate(0 ${r + 13})`}>
            <rect x="-19" y="-11" width="38" height="22" rx="8" fill="#0B0D09" />
            <text y="6" className="guide-number" fill={hot ? '#D4FF3A' : '#F3F5EA'}>{pot}</text>
          </g>
        )}
      </g>
    </g>
  );
}

// A player behind a podium. The origin is at the foot.
function Podium({ x, y, color, name, score }: { x: number; y: number; color: string; name: string; score: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse rx="36" ry="8" fill="none" stroke={color} strokeWidth="2.500" />
      <circle cy="-71" r="16" fill="#F3F5EA" /><circle cy="-71" r="9.500" fill={color} />
      <path d="M-29-54h58l-5 54h-48z" fill="#3A4130" /><path d="M-24-49h48l-3 32h-42z" fill="#0B0D09" />
      <text y="-37" className="guide-name" fill="#B4B9A7">{name}</text>
      <text y="-21.500" className="guide-number small" fill="#F3F5EA">{score}</text>
    </g>
  );
}

// The floor and the lights of the studio
const Studio = () => (
  <>
    <path d="M0 150h340v50H0z" fill="#1D2217" />
    <ellipse cx="170" cy="178" rx="150" ry="20" fill="none" stroke="#D4FF3A" strokeWidth="2.500" opacity="0.75" />
    <g fill="none" stroke="#D4FF3A" strokeWidth="1.500" opacity="0.35"><path d="M22 150C4 90 20 30 60 0M318 150c18-60 2-120-38-150" /></g>
  </>
);
const Picture = ({ children }: { children: React.ReactNode }) => <svg className="guide-picture" viewBox="0 0 340 200" aria-hidden="true">{children}</svg>;

export const WelcomeArt = ({ solo }: { solo: boolean }) => (
  <Picture>
    <Studio />
    <rect x="78" y="12" width="184" height="62" rx="9" fill="#D4FF3A" />
    <text x="170" y="52" className="guide-sign" fill="#14170F">{SHOW_NAME}</text>
    {solo ? (
      <><Ball topic="world" x={44} y={98} order={0} /><Ball topic="culture" x={296} y={98} order={1} /></>
    ) : (
      <><Podium x={48} y={170} color="#FF9FD6" name="Aino" score="0" /><Podium x={292} y={170} color="#7CCBFF" name="Leo" score="0" /></>
    )}
    <Host x={170} y={102} />
  </Picture>
);

export const PotsArt = () => (
  <Picture>
    <Studio />
    <Ball topic="sport" x={48} y={66} pot={0} order={0} />
    <Ball topic="food" x={124} y={38} pot={40} order={1} />
    <Ball topic="history" x={216} y={38} pot={140} order={2} />
    <Ball topic="science" x={292} y={66} pot={60} order={3} />
    <Host x={170} y={118} scale={0.92} look={3} />
  </Picture>
);

// The pot goes to the one who picked it, or to the others
export const PrizeArt = ({ solo }: { solo: boolean }) => (
  <Picture>
    <rect width="170" height="200" fill="#D4FF3A" /><rect x="170" width="170" height="200" fill="#23291C" />
    <text x="16" y="30" className="guide-heading" fill="#14170F">You know it</text>
    <text x="324" y="30" className="guide-heading end" fill="#F3F5EA">You miss it</text>
    <Podium x={62} y={182} color="#FFB36B" name="You" score="+140" />
    {solo ? <Host x={262} y={98} scale={0.92} look={-4} eats /> : (
      <><Podium x={236} y={182} color="#FF9FD6" name="Aino" score="+70" /><Podium x={302} y={182} color="#7CCBFF" name="Leo" score="+70" /></>
    )}
    <g fill="none" strokeWidth="3" strokeLinecap="round" strokeDasharray="1 8">
      <path d="M142 86Q104 84 86 98" stroke="#14170F" /><path d={solo ? 'M198 92q26 4 46 24' : 'M198 80q38-6 60 14'} stroke="#D4FF3A" />
    </g>
    <Ball topic="history" x={170} y={82} pot={140} r={28} />
  </Picture>
);

// ---------- The kinds of questions ----------
const lime = { fill: '#D4FF3A' }, grey = { fill: '#59604C' };
const line = { fill: 'none', stroke: '#14170F', strokeWidth: 2.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const Mini = ({ children }: { children: React.ReactNode }) => <svg viewBox="0 0 48 36" aria-hidden="true">{children}</svg>;

const KINDS = (solo: boolean) => [
  { name: 'One of four', note: 'Fast is worth more', art: <Mini><rect {...grey} x="2" y="2" width="21" height="14" rx="4" /><rect {...lime} x="25" y="2" width="21" height="14" rx="4" /><rect {...grey} x="2" y="19" width="21" height="14" rx="4" /><rect {...grey} x="25" y="19" width="21" height="14" rx="4" /></Mini> },
  { name: 'Estimate', note: solo ? 'Close gives points too' : 'The closest gets 50 extra', art: <Mini><rect {...grey} x="2" y="22" width="44" height="7" rx="3.5" /><rect {...lime} x="2" y="22" width="28" height="7" rx="3.5" /><path d="M30 19l-7-9a7.500 7.500 0 1 1 14 0z" fill="#F3F5EA" /></Mini> },
  { name: 'Put in order', note: 'One mistake is not fatal', art: <Mini>{[14, 23, 32, 44].map((w, i) => <rect key={w} {...(i === 3 ? lime : grey)} x="2" y={2 + i * 8.5} width={w} height="6" rx="3" />)}</Mini> },
  { name: 'Several right', note: 'A wrong one costs points', art: <Mini>{[0, 1, 2, 3, 4, 5].map(i => <rect key={i} {...([0, 2, 4].includes(i) ? lime : grey)} x={2 + (i % 3) * 15.5} y={i < 3 ? 2 : 19} width="13" height="14" rx="4" />)}</Mini> },
  { name: 'Three clues', note: 'The sooner, the better', art: <Mini><rect {...lime} x="2" y="3" width="40" height="7" rx="3.500" /><rect {...grey} x="2" y="14" width="30" height="7" rx="3.500" /><rect x="3" y="26" width="42" height="5" rx="2.500" fill="none" stroke="#59604C" strokeWidth="2" strokeDasharray="3 4" /></Mini> },
  { name: 'True or false', note: 'Half the points', art: <Mini><rect {...lime} x="2" y="4" width="21" height="28" rx="5" /><rect {...grey} x="25" y="4" width="21" height="28" rx="5" /><path {...line} d="m8 18.500 3.500 3.500 6-7" /><path {...line} d="m31.500 14 8 8M39.500 14l-8 8" /></Mini> },
];

export const KindsArt = ({ solo }: { solo: boolean }) => (
  <ul className="guide-kinds">
    {KINDS(solo).map(({ name, note, art }) => <li key={name}>{art}<b>{name}</b><span>{note}</span></li>)}
  </ul>
);

// ---------- What makes the pots bigger ----------
const Chip = ({ value, secret = false }: { value: number; secret?: boolean }) => <i className={`guide-chip ${secret ? 'secret' : ''}`}><span>{value}</span></i>;
const Streak = ({ length }: { length: number }) => (
  <i className="guide-streak">{Array.from({ length: 5 }, (_, i) => <span key={i} className={i < length ? 'on' : ''} />)}</i>
);
const BOOST_ROWS = Object.entries(BOOSTS).map(([length, value]) => ({ length: Number(length), value }));

export const ChipsArt = () => (
  <ul className="guide-rows">
    <li><span className="guide-chips"><Chip value={CHIPS.fastest} /></span><p><b>The fastest right answer</b> adds it to any pot</p></li>
    <li><span className="guide-chips"><Chip value={CHIPS.last} /></span><p><b>The last place</b> gets one every time all have picked</p></li>
    <li><span className="guide-chips stack">{SECRET_CHIPS.map(v => <Chip key={v} value={v} secret />)}</span><p><b>Your secret chips</b> hide in a pot until someone wins it</p></li>
    <li><Streak length={BOOST_ROWS[0]!.length} /><p><b>{BOOST_ROWS[0]!.length} or {BOOST_ROWS[1]!.length} right in a row</b> boost your own pick by {BOOST_ROWS[0]!.value} or {BOOST_ROWS[1]!.value}</p></li>
  </ul>
);

export const StreaksArt = () => (
  <ul className="guide-rows big">
    {BOOST_ROWS.map(({ length, value }) => <li key={length}><Streak length={length} /><p><b>{length} right in a row</b> give a boost of {value}</p></li>)}
  </ul>
);

// ---------- Ten Bowls ----------
// A bowl upside down, 56 wide. The origin is in the middle of its rim.
const Lid = ({ x, y, turn = 0 }: { x: number; y: number; turn?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <rect x="-9" y="-33" width="18" height="7" rx="2.500" fill="#C3C8B4" />
    <path d="M-28 0c0-18 9-28 20-28H8c11 0 20 10 20 28Z" fill="#F3F5EA" /><rect x="-30" y="-4" width="60" height="7" rx="3.500" fill="#D9DDCB" />
  </g>
);
const Plate = ({ x, y, right }: { x: number; y: number; right: boolean }) => (
  <g transform={`translate(${x} ${y})`}>
    <ellipse rx="29" ry="9" fill={right ? '#D4FF3A' : '#FF6B5E'} />
    <path d={right ? 'm-7-1 5 4L8-5' : 'M-5-4 5 4M5-4-5 4'} fill="none" stroke="#14170F" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </g>
);

export const BowlsArt = () => (
  <Picture>
    <Studio />
    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => {
      const [x, y] = [38 + (i % 5) * 66, i < 5 ? 86 : 162];
      if (i === 1 || i === 8) return <Plate key={i} x={x} y={y} right />;
      if (i === 5) return <Plate key={i} x={x} y={y} right={false} />;
      return i === 3 ? <g key={i}><Plate x={x} y={y} right /><Lid x={x + 6} y={y - 24} turn={-14} /></g> : <Lid key={i} x={x} y={y} />;
    })}
  </Picture>
);

export const DareArt = () => (
  <Picture>
    <rect width="170" height="200" fill="#D4FF3A" /><rect x="170" width="170" height="200" fill="#23291C" />
    <text x="16" y="30" className="guide-heading" fill="#14170F">You stop</text>
    <text x="324" y="30" className="guide-heading end" fill="#F3F5EA">You dare</text>
    <Podium x={85} y={182} color="#FFB36B" name="You" score="+90" />
    <Lid x={228} y={92} /><Plate x={294} y={92} right={false} />
    <Podium x={255} y={182} color="#FFB36B" name="You" score="+140?" />
  </Picture>
);
