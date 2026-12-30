import { RISE, type HandPlaces } from '../../cards/hand';

// The own cards: buttons without a picture on top of the cards in 3D
export default function HandButtons<Card extends string | number>({ hand, nameOf, isUp, can, pressed, nth, disabled, onPress }: {
  hand: HandPlaces<Card>;
  nameOf: (card: Card) => string;
  // Is the card raised above the others, and may it be used now?
  isUp: (card: Card) => boolean;
  can: (card: Card) => boolean;
  // Chosen, in a game where cards are chosen first
  pressed?: (card: Card) => boolean;
  // The place of a chosen card, when their order matters
  nth?: (card: Card) => number | undefined;
  disabled: boolean;
  onPress: (card: Card) => void;
}) {
  return (
    <ul className="lc-hand" aria-label="Your cards">
      {hand.cards.map(({ card, px, py, roll }) => (
        <li key={card}>
          <button
            aria-label={nameOf(card)} aria-disabled={!can(card)} aria-pressed={pressed?.(card)} disabled={disabled} className={pressed?.(card) ? 'chosen' : ''} data-nth={nth?.(card)}
            style={{ width: hand.w, height: hand.h, transform: `translate(${px - hand.w / 2}px, ${py - hand.h / 2 - (isUp(card) ? hand.h * RISE : 0)}px) rotate(${-roll}rad)` }}
            onClick={() => onPress(card)}
          />
        </li>
      ))}
    </ul>
  );
}
