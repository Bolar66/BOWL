import type { CSSProperties, ReactNode } from 'react';
import type { Colour, HouseRules, Sign } from '../../../../shared/lastCard';
import GuidePages, { type GuidePage } from '../GuidePages';
import CardFace, { ColourTag } from './CardFace';

type Shown = readonly [Colour | null, Sign?];
const Cards = ({ cards, small = false, children }: { cards: readonly Shown[]; small?: boolean; children?: ReactNode }) => (
  <div className={`lc-guide-cards ${small ? 'small' : ''}`}>
    {cards.map(([colour, sign], i) => <span key={i} style={{ '--i': i - (cards.length - 1) / 2 } as CSSProperties}><CardFace colour={colour} sign={sign} /></span>)}
    {children}
  </div>
);

const DRAWING = 'Nothing fits?';
const PAGES: GuidePage[] = [
  {
    art: <Cards small cards={[['tomato', '3'], ['tomato', 'skip'], ['honey', '8'], ['honey', '+2'], ['jade', '5'], ['violet', '1'], [null, 'wild']]} />,
    title: 'Get rid of your cards',
    text: 'Everybody gets seven. The first with an empty hand wins the round.',
  },
  {
    art: <Cards cards={[['jade', '7'], ['jade', '3'], ['tomato', '7']]}><p className="lc-guide-colour jade"><ColourTag colour="jade" /></p></Cards>,
    title: 'Follow the colour',
    text: 'Throw a card with the same colour, number or sign as the last one. The arrows on the table have the colour you must follow.',
  },
  {
    art: <Cards cards={[[null], [null], ['jade', '9']]} />,
    title: DRAWING,
    text: 'Draw one card. If it fits, you may throw it at once.',
  },
  {
    art: <Cards small cards={[['tomato', 'skip'], ['honey', 'reverse'], ['violet', '+2'], [null, 'wild'], [null, '+4']]} />,
    title: 'Special cards',
    text: 'Skip the next player, turn the direction of the arrows, give two cards, or choose the colour. A wild +4 also gives four.',
  },
  {
    art: <Cards cards={[[null, '+4']]}><p className="lc-guide-say">I doubt that!</p></Cards>,
    title: 'Doubt a +4',
    text: 'It is allowed only without a card of the colour to follow. Doubt it: if you are right, the other player takes the four. If you are wrong, you take six.',
  },
  {
    art: <Cards cards={[['violet', '4'], ['honey', '4']]}><p className="lc-guide-say lime">Last card!</p></Cards>,
    title: 'Call “Last card!”',
    text: 'Press the button when you throw your second to last card. If somebody notices that you forgot, you take two.',
  },
];

// How Last Card is played, with its real cards
export default function LastCardGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <GuidePages className="lc-guide" open={open} pages={PAGES} onClose={onClose} />;
}

// The same in the pause menu, as a list
export const LastCardRules = ({ stacking, together, untilFits }: HouseRules) => (
  <ul className="table-rules lc-rules">
    {PAGES.map(({ title, text }) => <li key={title}><b>{title}</b> {untilFits && title === DRAWING ? 'Draw until you get a card that fits. You may throw it at once.' : text}</li>)}
    {stacking && <li><b>Stacking is on</b> Answer a +2 with a +2, or a +4 with a +4, and the next player takes them all.</li>}
    {together && <li><b>Several at once</b> You may throw all your cards with the same number or sign. The first one must fit, and the last one is on top. Every card does what it says, so two skips skip two players.</li>}
  </ul>
);
