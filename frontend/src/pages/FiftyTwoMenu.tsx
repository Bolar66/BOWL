import GameMenu from '../components/GameMenu';

// The front page of 52
export default function FiftyTwoMenu() {
  return (
    <GameMenu
      kind="fifty-two"
      path="/fifty-two"
      title="52"
      back={{ to: '/cards', text: 'Card Table' }}
      lead="Poker and tricks with the same five cards. Change your cards, tell your hand or hide it, and take the last trick. The first with 52 points wins."
      roomText={<>Create a room for <span className="nowrap">2–6 players</span></>}
      soloText="Against bots"
    />
  );
}
