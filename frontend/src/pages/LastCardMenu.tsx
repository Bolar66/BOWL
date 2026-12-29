import GameMenu from '../components/GameMenu';

// The front page of Last Card
export default function LastCardMenu() {
  return (
    <GameMenu
      kind="last-card"
      path="/last-card"
      title="Last Card"
      back={{ to: '/cards', text: 'Card Table' }}
      lead="A card game at the kitchen table. Follow the colour, get rid of your cards before the others, and remember to call the last one."
      roomText={<>Create a room for <span className="nowrap">2–6 players</span></>}
      soloText="Against bots"
    />
  );
}
