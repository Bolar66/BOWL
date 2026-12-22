// The rules of the trivia show in short for the pause menu. The guide in the lobby tells them with pictures.
export default function TriviaRules({ solo }: { solo: boolean }) {
  return (
    <ul className="flag-rules">
      <li><b>Points:</b> up to 100 for a right answer and 50 more for speed. In an estimate a close guess is enough, and the closest one gets 50 extra.</li>
      <li><b>Pots:</b> every topic has a pot that grows while nobody picks it. {solo ? 'Answer well, and the pot is yours. Otherwise the bowl eats it.' : 'If you pick the topic and answer well, the pot is yours. If not, those who knew steal it.'}</li>
      {!solo && <li><b>Turns:</b> everyone picks a topic equally often. A small contest decides who starts, and the order turns around after every lap.</li>}
      {!solo && <li><b>Chips:</b> the fastest right answer adds 20 to a pot, and the last place 60 after every lap. You also have three secret chips (20, 40 and 60) to hide in any pot.</li>}
      <li><b>Streaks:</b> three right answers in a row give a boost of 60 and five give 100. Add it to a pot on your own turn.</li>
      <li><b>Pause:</b> the clock stops{solo ? '' : ' for everyone'}, and the game goes on when {solo ? 'you are' : 'all players are'} ready.</li>
    </ul>
  );
}
