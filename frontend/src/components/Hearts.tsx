import Icon from './Icon';

const MAX_HEARTS = 3;

// The hearts a player has left; a lost one stays as an outline
export default function Hearts({ left, size = 13 }: { left: number; size?: number }) {
  return (
    <span className="hearts" role="img" aria-label={`${left}/${MAX_HEARTS} sydäntä jäljellä`} title={`${left}/${MAX_HEARTS} sydäntä. Myöhästyminen vie yhden.`}>
      {Array.from({ length: MAX_HEARTS }, (_, i) => (
        <Icon key={i} name="heart" size={size} className={i < left ? 'heart' : 'heart lost'} />
      ))}
    </span>
  );
}
