// The rules of the flag quiz for the pause menu
export default function FlagRules() {
  return (
    <ul className="flag-rules">
      <li><b>Points:</b> 100 for a right answer and up to 50 more for speed. An almost correct spelling gives half.</li>
      <li><b>Streak:</b> from the third right answer in a row you get +10, +20… (at most +50).</li>
      <li><b>Typing:</b> English and Finnish names, abbreviations and familiar alternatives all count (Holland, USA). You can leave out accents and punctuation.</li>
      <li><b>Neighbours:</b> only borders on land count, not a bridge or a strait.</li>
      <li><b>Hints:</b> 50/50 removes two wrong options, and the first letter also shows how long the name is.</li>
      <li><b>Pause:</b> the clock stops for everyone, and the game goes on when all players are ready.</li>
    </ul>
  );
}
