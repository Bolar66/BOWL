import type { Line } from '../../../shared/speech';
import type { TriviaGame } from '../../../shared/trivia';

// What the host says. Each line has been recorded beforehand (public/voice), and its text is in the bubble. The names of
// the players and the points are only in the text, because the voice cannot know them.

export const LINES: Readonly<Record<Line, string>> = {
  welcome: 'Good evening, and welcome to Brain Bowl! I’m your host. And yes, I am a bowl.',
  'welcome-back': 'Welcome back to Brain Bowl! Shall we go again?',
  'story-rivals': 'Wait, I remember you! This is going to be interesting.',
  'story-new': 'And we have a new face tonight. Be nice!',
  'solo-start': 'Just you and me tonight. Let’s see what you know!',
  'solo-last': 'This is the last question. Make it count!',
  'solo-end': 'And that’s our show! Thank you for playing.',
  'solo-record': 'That is a new record! The crowd goes wild!',
  'last-round': 'This is the last round. It all comes down to this!',

  opener: 'But first: who gets to start?',
  'open-guess': 'Watch closely. How many balls are in my bowl?',
  'open-guess-now': 'So, how many did you see?',
  'open-answer': 'Let me count them. And the answer is…',
  'open-buzz': 'Get ready to press the button. When it turns green, hit it!',
  'buzz-early': 'Too early! To the back of the line.',
  'open-luck': 'Let’s leave this one to luck. Who will it be?',
  'start-me': 'You start! And you get to drop the first chip into any pot.',
  'start-other': 'We have our starter!',

  'rules-1': 'Here’s the twist. Every topic has a pot, and it grows until somebody dares to pick it.',
  'rules-2': 'Get it right, and the pot is yours. Get it wrong, and the others steal it!',
  'chips-first': 'Time for chips! The fastest right answer adds 20 points to any pot. And you all have three secret chips. Nobody sees where they go.',
  'chips-1': 'It’s time for the chips!',
  'chips-2': 'Who wants to add some chips?',
  'chip-fast-me': 'You were the fastest! Drop 20 points into any pot.',
  'chip-last-me': 'You’re in last place, so here’s a big chip for you. Use it well.',
  'chip-last-other': 'Last place gets a big chip. This is not over yet!',
  'secret-1': 'Ooh, a secret chip! Where did that one go?',
  'secret-2': 'Somebody is up to something.',

  'my-turn-1': 'You’re up first. Catch a ball!',
  'my-turn-2': 'It’s your turn again. Play it safe, or go for the big one?',
  'my-turn-3': 'Your pick! Which pot are you after?',
  'again-me': 'The order turns around, so it’s you again!',
  'again-other': 'The order turns around: the same player goes again!',
  'their-turn-1': 'You’re up next. What will it be?',
  'their-turn-2': 'Your pick! And don’t let the others know what you’re thinking.',
  'their-turn-3': 'Over to you. How brave are we feeling?',
  'pick-solo-1': 'Pick a topic, any topic!',
  'pick-solo-2': 'What shall we talk about next?',
  'too-slow': 'Too slow! I’ll pick one for you.',
  'pick-safe': 'Playing it safe, I see.',
  'pick-safe-2': 'A small pot. Clever, or scared?',
  'pick-mid': 'Ooh, good choice!',
  'pick-mid-2': 'Interesting. Very interesting.',
  'pick-mid-3': 'Oh, I like this one!',
  'pick-big': 'Whoa, the big one! Now that’s brave.',
  'pick-big-2': 'The biggest pot of them all! The crowd loves it!',
  'pick-big-3': 'Big pot, big pressure!',
  'boost-me': 'You raise the stakes! I love it.',
  'boost-other': 'The stakes just went up!',

  'ten-rules-1': 'Ten bowls, and ten answers. But only some of them are right!',
  'ten-rules-2': 'Take turns to open one, or stop and keep your points. Open a wrong one, and they are gone!',
  'ten-rules-me': 'Open as many as you dare, and stop to keep your points. Open a wrong one, and they are gone!',
  'ten-right-1': 'Yes, that one is right!',
  'ten-right-2': 'Right! It’s getting hot in here.',
  'ten-right-3': 'Right! And the next one is worth even more.',
  'ten-wrong-1': 'Oh no! All those points, gone!',
  'ten-wrong-2': 'Ouch! That was the wrong bowl.',
  'ten-wrong-3': 'Oh dear. So many points, and all of them gone!',
  'ten-stop-1': 'Smart! Those points are safe.',
  'ten-stop-2': 'A wise bowl knows when it is full.',
  'ten-rest': 'Let’s see what you left on the table.',
  'ten-all': 'You found them all! What a table!',

  closest: 'The closest guess gets 50 extra points.',
  'pick-right': 'Pick all the right ones. But careful, a wrong one costs you!',
  order: 'Put them in the right order!',
  clues: 'Three clues. The sooner you know it, the more points you get!',
  'clue-next': 'Here’s another clue.',
  'clue-last': 'And this is the last clue!',
  'true-false': 'True or false?',
  'locked-1': 'Locked in! Let’s see what the others think.',
  'locked-2': 'All right, no turning back now.',
  'locked-3': 'Quick hands! Let’s wait for the others.',

  'right-1': 'That’s right!',
  'right-2': 'Yes! Correct!',
  'right-3': 'Exactly! Well done!',
  partly: 'Partly right. I’ll give you some points for that.',
  near: 'You were the closest of them all!',
  exact: 'Spot on! Exactly right!',
  'wrong-1': 'Oh no, not this time.',
  'wrong-2': 'Ouch. That’s not it.',
  'time-up': 'Time’s up!',
  'nobody-knew': 'Nobody got that one. Tough crowd!',
  'everybody-knew': 'Everybody knew that! Was it too easy?',
  'streak-3': 'Three in a row! You earn a boost. Use it on your own turn.',
  'streak-5': 'Five in a row! That is a huge boost!',
  'streak-other': 'Three in a row! Watch out, that’s a boost.',

  'secret-open': 'But wait! There’s a secret chip in this pot!',
  'pot-mine': 'And the pot is yours!',
  'pot-theirs': 'And that’s how you win a pot!',
  'pot-i-steal': 'You steal the pot! Oh, that is ruthless.',
  'pot-stolen': 'Oh dear, the pot is stolen!',
  'pot-kept': 'Nobody knew? Then the pot stays with me. And it keeps growing.',
  'pot-kept-last': 'Nobody knew? Then this pot stays with me.',
  'lead-me': 'And you take the lead!',
  'lead-new': 'We have a new leader!',

  'win-me': 'You win! What a night! I have never been this full of joy.',
  'win-other': 'And we have a winner! What a night!',
  'win-tie': 'It’s a tie! What a night!',

  'topic-finland': 'Finland!',
  'topic-world': 'The world!',
  'topic-history': 'History!',
  'topic-science': 'Science!',
  'topic-culture': 'Culture!',
  'topic-sport': 'Sport!',
  'topic-food': 'Food and drink!',
};

// The lines that only one kind of a game needs: a player who plays alone never hears of chips, stealing or the lead
const ALONE = /^(solo-|pick-solo-|ten-rules-me)/;
const TOGETHER = /^(welcome|story-|last-round|opener|open-|buzz-early|start-|rules-|chip|secret-|my-turn-|again-|their-turn-|boost-other|closest|near|locked-|nobody-knew|everybody-knew|streak-other|pot-theirs|pot-i-steal|pot-stolen|lead-|win-|ten-rules-2)/;
// Neither game needs the lines of the other. The first words and the end of the show are the same.
const OF_TEN = /^ten-/;
const OF_POTS = /^(opener|open-|buzz-early|start-|rules-|chip|secret-|my-turn-|again-|their-turn-|pick-|too-slow|boost-|closest|order|clue|true-false|locked-|partly|near|exact|nobody-knew|everybody-knew|streak-|pot-)/;

// In the order in which the first game needs them
export const linesFor = (alone: boolean, game: TriviaGame = 'pots') =>
  (Object.keys(LINES) as Line[]).filter(line => !(alone ? TOGETHER : ALONE).test(line) && !(game === 'ten' ? OF_POTS : OF_TEN).test(line));
