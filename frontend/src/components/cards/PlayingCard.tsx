import { SUITS } from '../../cards/suits';
import './PlayingCard.css';

// An ordinary playing card outside the 3D table: in the guide, on the posters and in the bowls. It is the same card as in
// cards/faces.ts, drawn with fewer details. A card is 'Kh' or 'Ts'; without a name it shows its back.
const HATS: Record<string, string> = {
  K: 'M31 60 25 32l13 12 13-20 13 20 13-12-6 28Z',
  Q: 'M30 60c-1-11 1-19 7-26 3 8 6 9 8 7 1-8 3-13 6-17 3 4 5 9 6 17 2 2 5 1 8-7 6 7 8 15 7 26Z',
  J: 'M31 60c-1-16 9-24 21-24s20 9 19 24Z',
};

export default function PlayingCard({ card }: { card?: string }) {
  const [rank, suit] = card ?? '';
  if (!rank || !suit) {
    return (
      <svg className="pc" viewBox="0 0 100 140" aria-hidden="true">
        <rect className="pc-paper" width="100" height="140" rx="11" />
        <rect className="pc-back" x="6" y="6" width="88" height="128" rx="7" />
        <path className="pc-waves" d="M6 26q11-11 22 0t22 0 22 0 22 0M6 44q11-11 22 0t22 0 22 0 22 0M6 98q11-11 22 0t22 0 22 0 22 0M6 116q11-11 22 0t22 0 22 0 22 0" />
        <circle className="pc-seal" cx="50" cy="70" r="24" />
        <path className="pc-logo" d="M35 69h30c0 9-6 14-15 14s-15-5-15-14Z" />
        <circle className="pc-ball" cx="50" cy="60" r="5" />
      </svg>
    );
  }
  const court = HATS[rank];
  return (
    <svg className={`pc ${'hd'.includes(suit) ? 'red' : ''}`} viewBox="0 0 100 140" aria-hidden="true">
      <rect className="pc-paper" width="100" height="140" rx="11" />
      <text x="7" y="37" className={rank === 'T' ? 'ten' : ''}>{rank === 'T' ? '10' : rank}</text>
      <path d={SUITS[suit]} transform="translate(7.5 43) scale(1.04)" />
      {court ? (
        <g transform="translate(14 8)">
          <rect className="pc-panel" x="24" y="0" width="56" height="124" rx="5" />
          <path className="pc-gold" d={court} />
          <path className="pc-bowl" d="M28 60h48c0 19-9 32-24 32S28 79 28 60Z" />
          <path className="pc-gold" d="M25 57h54v5H25Z" />
          <path className="pc-face" d="M43 68a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm18 0a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z" />
          <path className="pc-smile" d="M46 79q6 6 12 0" />
          <path className="pc-collar" d="M26 124c1-17 10-28 26-28s25 11 26 28Z" />
        </g>
      ) : <path d={SUITS[suit]} transform="translate(33 70) scale(2.6)" />}
    </svg>
  );
}
