# Bug diary

Five real faults of BOWL: what went wrong, how it was found, and which test now keeps it from coming back. They were picked because each was found in a different way.

## 1. A flag that was hidden by nothing

**What went wrong.** In a pixelated question the flag should start as a few large squares. The flags of Germany, Estonia and the Netherlands were there complete from the first moment.

**Why.** The coarsest grid had three rows of squares, and those flags have three stripes. Every row of squares was exactly one stripe.

**How it was found.** By playing. Nobody had thought of it while reading the code, because the code did exactly what it said.

**The fix.** All 235 flags were compared with every grid by a script. 15 flags were complete on the first grid. The grids now never meet the edges of the stripes, and one is left: in the flag of Morocco the small star is a dull spot at that size.

**The test.** [`pixelSteps.test.ts`](../frontend/tests/unit/pixelSteps.test.ts) · Pull request [#42](https://github.com/Bolar66/BOWL/pull/42)

## 2. The player who was not there

**What went wrong.** If a connection closed at an unlucky moment, Rock Paper Scissors never started, and in the Flag Quiz every question took the full time although everyone had answered.

**Why.** When a player joined, the server first asked the database for their picture and then gave them a seat. If the connection closed during that question, the leaving was handled before the joining. The seat was then taken for ever by somebody who had already gone.

**How it was found.** By reading the code with one question in mind: what if the connection closes on this very line? Brain Bowl did the two things in the other order, and did not have the fault.

**The fix.** The seat is taken first and the picture asked after it, in every game.

**The test.** “A player whose connection closes meanwhile does not stay in the room” in [`connections.test.ts`](../backend/tests/integration/connections.test.ts), which runs the same way for each game · Pull request [#96](https://github.com/Bolar66/BOWL/pull/96)

## 3. Statistics from games that somebody never played

**What went wrong.** A player who had closed the app hours ago could get new games, losses and hands in their statistics, if the friends went on playing.

**Why.** When a player leaves, a bot takes the seat, so that the player can come back to it. Everything that was saved used the list of seats and not the list of people.

**How it was found.** By following one whole evening of a group of friends through the code, step by step, instead of one feature at a time.

**The fix.** The room keeps a separate list of the people who have been in the game, and only their results are saved.

**The test.** “A game that a player was not in is not saved for them, although a bot plays it with their name” in [`rockPaperScissors.test.ts`](../backend/tests/database/rockPaperScissors.test.ts). It plays the evening against a real database, because the fault was in what was written there · Pull request [#158](https://github.com/Bolar66/BOWL/pull/158)

## 4. A translation that stopped the game

**What went wrong.** With the page translation of Chrome, the game stopped at “Something went wrong” after the first round.

**Why.** Chrome offers to translate a page in English, and does it by itself if the player has chosen so once. The translation replaces the texts of the page. React could not find them any more.

**How it was found.** By a script that changes a page in the same way as the translation does, after thinking about what is different on the phone of somebody else.

**The fix.** The page asks browsers not to translate it. The cost is told in the pull request: a player who does not read English cannot have the page translated.

**The test.** [`translation.test.ts`](../frontend/tests/unit/translation.test.ts) · Pull request [#206](https://github.com/Bolar66/BOWL/pull/206)

## 5. A round that ended while nobody was looking

**What went wrong.** If somebody who played alone with bots reloaded the page just when a round ended, the next round never came, and the game could not end.

**Why.** After it had saved a round, the server looked at whether anybody was connected, and gave up if nobody was. That check was meant for rooms that had been closed. During a reload nobody is connected for a second.

**How it was found.** By a script that sent random messages, disconnections and returns to 24 rooms at the same time, and looked for rooms that had stopped.

**The fix.** The server checks whether the room still exists, not whether somebody is looking at it.

**The test.** “A round that ends while nobody is connected does not stop the game” in [`kpsl.test.ts`](../backend/tests/integration/kpsl.test.ts) ends a round in three places while everybody is away · Pull request [#214](https://github.com/Bolar66/BOWL/pull/214)

## What they have in common

Each fix came with a test, and the rule of this project is that the test must fail without the fix. Only one of the five was a mistake in a calculation. The other four were about time and place: what happens when things come in another order, when somebody leaves in the middle, or when the browser does something that nobody asked for.
