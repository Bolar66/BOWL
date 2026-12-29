import GameMenu from '../components/GameMenu';

// The front page of Texas hold'em
export default function HoldemMenu() {
  return (
    <GameMenu
      kind="holdem"
      path="/holdem"
      title="Texas Hold’em"
      back={{ to: '/cards', text: 'Card Table' }}
      lead="Poker at the BOWL Open: two cards of your own, five on the table, and the nerve to stay in. The chips are only for play, and the bowl beside the table helps if you are new to this."
      roomText={<>Create a room for <span className="nowrap">2–6 players</span></>}
      soloText="Against bots"
    />
  );
}
