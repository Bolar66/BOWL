import GameMenu from '../components/GameMenu';

// The front page of shuffleboard
export default function ShuffleboardMenu() {
  return (
    <GameMenu
      kind="shuffleboard"
      path="/shuffleboard"
      title="Shuffleboard"
      lead="A long waxed table in 3D. Slide your weights as near the far end as you dare, and knock the others off."
      roomText="Create a room for two"
      soloText="Against Otto, the bot"
      offline="/shuffleboard/offline"
    />
  );
}
