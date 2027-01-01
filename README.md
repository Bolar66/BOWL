# BOWL

[![CI](https://github.com/Bolar66/BOWL/actions/workflows/ci.yml/badge.svg)](https://github.com/Bolar66/BOWL/actions/workflows/ci.yml)
[![CodeQL](https://github.com/Bolar66/BOWL/actions/workflows/codeql.yml/badge.svg)](https://github.com/Bolar66/BOWL/actions/workflows/codeql.yml)

A mobile-first web app for playing quick real-time games with friends.

**Live demo: [bowl-weur.onrender.com](https://bowl-weur.onrender.com)** — press *Play now* to play as a guest without a password. The API runs on Render's free tier, so the first request after a quiet period can take about a minute while the server wakes up; the app shows its own loading screen meanwhile.

![Five phone screens: the game menu with the Daily Bowl and a bowl for each game, scissors winning a round of Rock Paper Scissors, a Flag Quiz question whose flag is revealed tile by tile, picking a topic by its pot in Brain Bowl, and a weight sliding along the table of Shuffleboard](docs/screenshots.png)

![The 3D studio of Brain Bowl on a wide screen: the host is a bowl with a face, the topics fly around as balls with their pots, and the players stand behind their podiums](docs/wide-screen.png)

<img src="docs/gameplay.gif" alt="One round of Rock Paper Scissors against three friends" width="280">

## Features

**Rock Paper Scissors**
- 2–4 players in a room joined with a 4-character code or an invite link; empty seats can be filled with bots
- Classic rules or the five-hand Lizard–Spock variant, adjustable win target and turn timers
- Everyone picks secretly and the hands are revealed at the same time; missing the timer costs a heart
- Ready check before the game, pause menu, and reconnecting to a game in progress
- A ring timer that shows who has already picked; the hands meet in the middle of the bowl, where the winning one lands on top
- A tiebreaker when several players reach the win target in the same round
- Beat the Bowl, a practice mode of 30 quick rounds: the bowl learns how you play and tells your habits at the end. Its hand is locked with a SHA-256 seal before you pick, and your own browser opens the seal. Without a connection the same game runs in the browser
- Your own profile tells how easy you are to read, counted from your latest hands
- **Knockout**, a cup for 3–8 players in a room of its own: the names are drawn into a bracket that ends in the bowl, two play at a time, and the others guess who goes through and cheer. Nobody is told a guess before the match begins, or a hand before both have picked

**Flag Quiz**
- Solo or with friends, four difficulty levels from well-known flags to typing the country name
- Typed answers count in English and in Finnish, with a small spelling mistake forgiven for half the points
- Geography too: some questions show a flag and ask which countries are its neighbours by land
- Optional effects that make a question harder: a pixelated flag that sharpens, tiles that open across the flag, or a mirrored flag
- Optional hints, personal records per level and length, and a practice round for missed flags

**Brain Bowl (trivia)**
- A quiz show in a 3D TV studio (three.js): each player stands behind a podium, and the host is a bowl that juggles the topics, speaks and reacts to the answers
- Solo with records, or 2–6 players in a room; everyone picks a topic equally often
- The host reads the questions and, if the room wants, the explanations of the answers, too. He also remembers the earlier games of the players in the room: who has beaten whom, and who is there for the first time
- **Ten Bowls**, another game in the same studio: one question and ten answers, each on its own bowl, and four to seven of them are right. The players take turns to open one. The first right answer gives 20 points and every next one 10 more, a wrong one takes away the points of that question, and before each bowl a player may stop and keep them. 3, 5 or 8 questions out of 70, with records of their own
- Between the questions the players can throw tomatoes, roses and confetti at each other and at the host
- “Something wrong?” beside an answer reports the question with one tap; the reports of one evening come to the maintainer in one e-mail
- The view behind the studio follows the time of the year: paper stars at Christmas, fireworks at New Year, northern lights in winter and a white night in summer (`?season=summer` in the address of a game shows another one)
- 700 questions in seven topics, each stored with its sources and a short explanation of the answer, and six kinds of tasks: four options, a measuring stick, put in order, pick the right ones, clues, and true or false
- Every topic has a pot that grows until somebody picks it. The picker wins it with a good answer; otherwise those who knew steal it
- The server remembers which questions each player has had, and gives a room the ones its players have seen least
- Every device follows the clock of the server, so the show runs at the same time for everyone; one that falls behind catches up, and a connection that has died is made again
- A first solo game downloads about 2.2 MB, the music and the voice included: a sound is loaded only when the game can need it, never when it is turned off, and the browser keeps it for a month
- The studio loads only when a game room is opened, lowers its picture quality on a slow device, and has a plain version for devices without WebGL

**Daily Bowl**
- The same five tasks for everyone each day: a flag, four options, a measuring stick, pick the right ones and put in order. One try at each, and nothing comes again for weeks
- The result can be shared as five coloured squares that tell nothing about the answers, and friends see each other’s results after their own last answer

**Shuffleboard**
- Table shuffleboard in 3D (three.js) for two players, or against Otto the bot on three levels: four weights each, and only the side nearest the far end scores
- The physics is shared code that uses only operations with the same result everywhere, so the server and both devices count the same path for every throw, down to the last bit. The server decides, and a device sends only how the weight left the hand
- The board is hollow like a real one, weights slow down and curve with their spin, and hits are counted at the exact moment of contact
- The camera knows how a throw will end before it is shown, so it can slow down for a close one and replay the best ones. The other player is seen aiming with a hand of their own
- A turn lasts 30 seconds. If the time runs out or a player leaves, Otto throws for them

**Last Card**
- A card game for 2–6 players, or alone against bots, around a kitchen table in 3D (three.js): follow the colour, the number or the sign of the last card, and be the first with an empty hand
- The arrows around the thrown cards have the colour that must be followed and go the way of the turn, so a changed direction is seen at once. The four colours also have a shape each, so nobody has to tell them apart by the colour alone
- A wild +4 may be a bluff, and the next player can doubt it. Whoever forgets to call “Last card!” takes two if somebody notices
- One round, or rounds until somebody has 200 or 500 points. The room has three house rules to switch on: stack the draw cards, throw several cards with the same number or sign at once, and draw until a card fits
- Every player sees only their own cards: the server never sends the others’ hands before the end of the round. A bot decides with what a player in its seat would know
- The game plays for a player who leaves, and gives the cards back when they return

**52**
- Poker and tricks with the same five cards, for 2–6 players or alone against bots, at the same kitchen table with an ordinary pack. A deal has three rounds: two of closed poker and one of tricks. The first with 52 points wins, and a straight flush wins at once
- Before each round the players change some of their cards. How many depends on the number of players, so that one pack is always enough
- In turns, the players tell their hand without showing it. They compare equal hands one word at a time and never tell more than is needed. Whoever stays silent gets no points, and the others can’t know whether there was something to hide
- The last trick is worth 5 points, and after it all hands are open and the best one gets its points once more

**Texas Hold’em**
- No-limit poker with play chips for 2–6 players, or alone against bots, in an arena in 3D: a tournament with rising blinds until one has all the chips, or a table game of 10, 20 or 30 hands
- Real rules: the least raise, all-ins with side pots, split pots, the dealer button and both blinds, also between two players and when somebody goes out
- Whoever wants can ask the bowl beside the table for a hint: what the cards make now, what could still come, how likely it is to win and what would be sensible. Each player chooses it alone, and only they see it ([`cards/coach.ts`](frontend/src/cards/coach.ts))
- The bots count their chances from what a player in their seat would see, compare them with the price and bluff now and then

**X-ray**
- Press X during a game to see the messages that the server really sends. The panel looks for the right answer in them, and tells which message brought it and how long after the question ([`xray/log.ts`](frontend/src/xray/log.ts))

**Social**
- Accounts or instant guest play (a guest can later add a password and keep their stats)
- Friends via friend codes, online status, game invites, public profiles with statistics
- A puppet of your own: an editor with a face, hair, hats, glasses and clothes to choose from. It is made of felt in 3D, becomes the profile picture, and plays in Rock Paper Scissors, Brain Bowl, Shuffleboard and the card games, where it follows the game with its eyes, hands and face
- Room chat with emotes
- Web Push notifications for invites and friend requests. The player who invites is told if the invite reached nobody, and can send a link instead
- Installable as a PWA, light and dark theme, sound effects and music
- Layouts of their own for a phone, a phone on its side and a wide screen; the bowl drawings and icons are SVG in the code

**Accessibility**
- Number keys pick hands and quiz answers, with key hints on desktop
- Dialogs keep keyboard focus inside, close with Escape and return focus to the button that opened them
- Animations follow the device's reduced-motion setting
- `eslint-plugin-jsx-a11y` in lint

## Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser (PWA)"]
        UI["React app<br/>service worker"]
    end

    subgraph Render
        Static["Static site<br/>bowl-weur.onrender.com<br/>CDN, CSP headers"]
        subgraph API["Node.js server · kpsl-peli.onrender.com"]
            REST["Express REST API<br/>/api/auth, /profile, /friends,<br/>/games, /flags, /trivia,<br/>/practice, /daily, /pictures,<br/>/push, /feedback, /faults"]
            WS["Socket.IO namespaces<br/>/ (rock-paper-scissors)<br/>/knockout · /flags<br/>/trivia · /shuffleboard<br/>/last-card · /fifty-two<br/>/holdem<br/>/presence"]
            Games["Game modules<br/>games/kpsl · games/knockout<br/>games/flags · games/trivia<br/>games/shuffleboard · games/lastCard<br/>games/fiftyTwo · games/holdem<br/>rooms in memory"]
        end
    end

    DB[("Neon PostgreSQL<br/>users, friends, stats,<br/>records, push subscriptions")]
    Push["Browser push services<br/>(FCM, Mozilla, Apple, Microsoft)"]
    Mail["Email service<br/>password reset email"]

    UI -- "HTML, JS, CSS" --> Static
    UI -- "HTTPS + JWT" --> REST
    UI -- "WebSocket + JWT" --> WS
    WS --> Games
    REST --> DB
    Games -- "results and stats" --> DB
    REST --> Push
    REST --> Mail
```

Key decisions:

- **The server is the referee.** Game state, timers, picks and quiz answers live on the server. A client only sends its own choice; other players' hands and the correct flag are sent only at the reveal, so they can't be read from the browser.
- **Some games need no server.** Shuffleboard against Otto and Beat the Bowl use the same rules in the browser as on the server (`shared/`). When there is no connection, a small stand-in for the server answers with the same messages (`frontend/src/offline/table.ts`), and the service worker has kept the files, so both can be played on a train.
- **One module per game.** `backend/src/games/<game>/` holds the rules (pure functions, unit-tested), room state and Socket.IO handlers. Each game has its own namespace, so adding a game doesn't touch the others. Most games share what they do the same way: rooms and connections (`games/roomConnection.ts`) and the clock with its pause (`games/clock.ts`). The card games also share their players and bots (`games/cardRooms.ts`).
- **Rules and message types live in one place.** `shared/` holds the rule table, setting limits, quiz levels and the types of every socket message. The server decides rounds and the UI explains them from the same table, and the compiler checks both the frontend's messages and the server's zod schemas against the same types. `shared/` has no dependencies and is compiled into both apps.
- **Frontend and API are separate services.** The frontend is a static site on a CDN, so it loads instantly even while the free-tier API is still waking up. The API's own origin only serves the API and a one-time page that moved existing players to the new address.
- **Pages load on demand.** Every page is a lazy route and libraries are in their own chunk. The first load dropped from 207 kB to 156 kB (gzip), game rooms load only when entered, and after a release browsers re-download only the ~22 kB app entry.
- **Rooms live in memory, results in the database.** Rooms are short-lived and need fast updates; finished games, statistics and records are written to PostgreSQL. When the server stops for a release, the rooms in use are saved, and the games go on in the new one. Migrations run automatically on every deploy.
- **Usage and faults are measured without tracking.** The server keeps one anonymous number per day, such as "flag quiz started solo", and counts the errors that happen in browsers. Nothing about the player is stored, and `npm run stats` prints both.

The alternatives and costs of the main decisions are in the [architecture decision records](docs/adr/README.md).

## Security

The app treats the browser as untrusted. Highlights:

- JWT pinned to HS256 with a server-side token version, so changing or resetting a password logs out every other device and closes their sockets
- bcrypt (cost 12) with constant-time login, per-account lockout and rate limits per IP and per user
- Every login is a row on the server: logging out ends it at once, also for a copy of the token, and a login with a password can be renewed for 30 days at most. An unused token expires in a week
- New passwords: at least 8 characters, checked against a bundled list of common leaked passwords (NIST SP 800-63B)
- Email addresses are attached only after a verification link is opened, and registration never reveals whether an address is already in use
- Re-entering the password is required to change the email address or delete the account
- Single-use password reset tokens stored as hashes; reset links are built from configuration, never from request headers
- Strict Content Security Policy on both services, request size limits, push endpoint allowlist against SSRF
- Username normalization against look-alike names (NFKC, no mixed scripts)
- Structured JSON logs (pino) and a security event log: failed logins, lockouts, password and e-mail changes and rate limit hits are stored for 90 days with the IP only as an HMAC hash
- CodeQL (security-extended), Dependabot alerts and security updates, `npm audit` and `eslint-plugin-security` in CI, GitHub Actions pinned to commit SHAs
- `main` is protected: changes land only through pull requests whose CI checks pass on top of the latest `main`

The threat model, all protections and the known limitations are in [SECURITY.md](SECURITY.md).

`cd backend && npm run attack` tries to cheat a server that it starts on your own computer, in twelve ways: a late answer, playing for somebody else, guessing room codes, a forged login, a message of 5 MB and others. It prints which protection stopped each one and in which file it is.

## Tech stack

| Part | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite, React Router, Framer Motion, three.js, Socket.IO client, service worker |
| Backend | Node.js, TypeScript, Express 5, Socket.IO, zod, `pg`, `node-pg-migrate`, `jsonwebtoken`, bcrypt, `express-rate-limit`, pino, web-push, Nodemailer |
| Database | PostgreSQL on Neon (separate branches for production and development) |
| Testing and CI | Vitest, Testing Library, Playwright, GitHub Actions, CodeQL, Dependabot |
| Hosting | Render Blueprint (`render.yaml`): a static site and a web service |

## Project structure

```
backend/
  migrations/      database migrations (node-pg-migrate)
  src/
    auth/          token signing, versioning and password hashing
    db/            connection pool and queries
    games/kpsl/    rock-paper-scissors: rules, rounds, rooms, socket handlers
    games/knockout/  the cup of rock-paper-scissors: bracket, matches and their clock, guesses, rooms, socket handlers
    games/flags/   flag quiz: countries, questions, records, rooms, socket handlers
    games/trivia/  trivia show: question bank, kinds of tasks, pots, chips, turns, rooms, socket handlers
    games/shuffleboard/  shuffleboard: the bot, turns and their clock, results, rooms, socket handlers
    games/lastCard/  Last Card: the table and its rules, the bots, turns and their clock, results, rooms, socket handlers
    games/fiftyTwo/  52: the three rounds of a deal, the bots, turns and their clock, results, rooms, socket handlers
    games/holdem/    Texas Hold’em: bets, blinds and pots, the bots, turns and their clock, results, rooms, socket handlers
    middleware/    authentication, rate limiting, login lockout
    monitoring/    faults in the browsers of the players, alerts to the maintainer
    security/      security event log
    usage/         anonymous daily totals and the stats command
    realtime/      Socket.IO server, message schemas, presence, room chat
    routes/        REST endpoints
    utils/         validation, email, push, room codes
    web/           handoff page on the API's old address, paths
  tests/           unit, integration and database tests
frontend/
  public/          service worker, manifest, flag images, music, the voice of the trivia host
  src/             pages, components, hooks, contexts
  src/studio/      the 3D studio of the trivia show: host, podiums, screens, camera and sounds
  src/table/       the 3D table of shuffleboard: aiming, slides, hands, camera, replays and sounds
  src/cards/       the 3D card table: the kitchen, the cards, the players around the table and the own hand
  tests/unit/      logic and component tests (Vitest, jsdom)
  tests/e2e/       browser tests that play the games (Playwright)
backend/scripts/   the attack and the load test, only for a server on your own computer
shared/            game rules, setting limits and socket message types used by both
docs/adr/          architecture decision records
docs/              screenshots for this README, the bug diary and the result of the load test
render.yaml        both Render services
SECURITY.md
```

## Running locally

Requires Node.js 24 or newer and a PostgreSQL database (for example a Neon development branch).

```bash
# backend: create backend/.env with at least DATABASE_URL and JWT_SECRET
cd backend
npm install
npm run migrate:up
npm run dev          # http://localhost:3001

# frontend (in another terminal)
cd frontend
npm install
npm run dev          # http://localhost:5173
```

### Environment variables (backend)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (required). Write `sslmode=verify-full` at its end: the server itself always checks the certificate of the database, but the migrations read the string as it is |
| `JWT_SECRET` | Secret for signing login tokens (required) |
| `FRONTEND_URL` | Frontend origin(s), comma-separated; only these are allowed by CORS. Leave unset in development, where the Vite dev server proxies `/api` and `/socket.io` to the backend |
| `APP_URL` | Origin used in password reset links (defaults to `FRONTEND_URL`) |
| `PORT`, `NODE_ENV` | Server settings |
| `LOG_LEVEL` | Log level (`info` by default; `debug`, `warn`, `error`, `silent`) |
| `BREVO_API_KEY`, `MAIL_FROM` | Email over HTTPS with [Brevo](https://www.brevo.com), for production: Render blocks the SMTP ports on free services. `MAIL_FROM` is a sender confirmed in Brevo |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Email with any SMTP server instead. Without either, emails are printed to the console in development, and in production the app says that it can't send email |
| `FEEDBACK_EMAIL` | Where player feedback is sent |
| `ALERT_EMAIL` | Where alerts about unusual activity are sent (defaults to `FEEDBACK_EMAIL`) |
| `STATS_DATABASE_URL` | Optional, only for `npm run stats`: the database to read the usage totals from, if not `DATABASE_URL` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push keys (`npx web-push generate-vapid-keys`) |

The frontend reads `VITE_SERVER_URL` (the API origin) at build time. Leave it unset in development to use the same origin through the Vite proxy.

No secrets are stored in the repository; on Render they are set in the service settings.

## Tests

**Backend:** Vitest tests that need no database or secrets. Database calls are mocked, and the integration tests start the real Express and Socket.IO server on a random port and play through it with real socket clients.

**Database:** a separate set of tests plays each game to the end against a real PostgreSQL and reads the statistics, the records and the account pages back through the API. It runs in CI after all migrations have been undone and run again. Locally it needs `TEST_DATABASE_URL`, a database that may be written to.

- **Unit:** game rules for all the games, the guessing of the practice game (it beats a player with habits but not plain luck), the physics of the shuffleboard table (distances, the drift of the hollow board, spin, hits), the trivia question bank (700 questions and the 70 of Ten Bowls in the right form, no duplicates, sources and an explanation for each), the rules of Ten Bowls, the draw and the bracket of a knockout cup, the bots of Last Card and 52 (whole games to the end), the pace of the trivia show against the real lengths of the recordings, the shared rule table and setting limits, socket message schemas, quiz answer checking, validation, room codes, push endpoint allowlist, login lockout, limits for making rooms and guessing codes, usage report
- **Integration:** full rock-paper-scissors, knockout, flag quiz, trivia, shuffleboard, Last Card, 52 and Texas Hold’em games over Socket.IO, and security tests for token revocation, forged and expired tokens, account takeover attempts, rate limits, SSRF, request size limits, security headers and the security event log (no passwords or raw IPs stored)

**Frontend:** Vitest and Testing Library tests in jsdom

- Logic: round announcements, the seats around the table for 2 to 4 players, the pile of hands after a round, the title and winners of a quiz result, the rules table (every hand beats exactly half of the others and every pair is decided once), win explanations, chat emoji
- Hooks: the rock-paper-scissors room (joining, picks, countdown, streaks, game over), the trivia room (also late messages, a dead connection and a return from the background), the shuffleboard room (a throw is sent again if the connection broke on the way) and the chat shared by all games, tested with a fake socket and no UI
- Components: number-key shortcuts, pick buttons, the dialog's focus trap, Escape and focus return, the reaction game on the server wake-up screen
- The Content Security Policy has no `unsafe-inline` or `unsafe-eval`, and the header served in production (`render.yaml`) matches the one defined in `vite.config.ts`

**End to end:** Playwright plays the games in real browsers: Chromium as a computer and an Android phone, and WebKit, the engine of Safari, as an iPhone. A guest plays a round of rock-paper-scissors against a bot, practises against the bowl, takes part in a knockout cup, answers a solo flag quiz question and a question of the trivia show, throws a weight in shuffleboard, plays a turn of Last Card, the first round of 52 and a hand of Texas Hold’em, then deletes the account through the UI. A test also fails on any page error or CSP violation.

```bash
cd backend && npm test          # backend unit and integration tests
cd backend && npm run test:database   # whole games against a real database (TEST_DATABASE_URL)
cd frontend && npm test         # frontend unit and component tests
cd frontend && npx playwright test   # E2E: needs the backend and `vite preview` running
```

On every pull request and every change to `main`, GitHub Actions runs:

- backend: lint (ESLint with `eslint-plugin-security`, no `any` in production code), type check, tests, build and `npm audit`
- frontend: lint, tests, type check, build and `npm audit`
- E2E: builds and starts the real backend against a throwaway PostgreSQL service container with a random JWT secret, serves the production build and plays with Playwright: alone, against a bot, and with two players in the same room

CodeQL scans the same changes, and the whole code weekly. All three CI jobs must pass on top of the latest `main` before a pull request can be merged.

### Load

`cd backend && npm run load` starts a server on your own computer and fills it with bots that play the Flag Quiz, Brain Bowl and Shuffleboard. A room that stops playing counts as a failure.

![7,000 games at the same time on one computer, with 95 % of the answers in 3 ms. The free service of the app would run out of processor time at about 3,000 games and of memory at about 5,000.](docs/load-test.svg)

The database and the network are left out, and a core of a free cloud service is slower than the one of the test computer. The real limit of the free service is therefore lower than the lines in the picture.

## Deployment

`render.yaml` is a Render Blueprint with two services built from `main`:

- **bowl** — the frontend as a static site with security headers (CSP, HSTS, `X-Frame-Options`)
- **kpsl-peli** — the API and Socket.IO server; database migrations run before each start

Both are deployed after a change to `main`. A pull request is always tested together with the latest `main` before it is merged, so a release has only code that has passed the checks as a whole. Render also waits for the checks that run again on `main`. If a newer change cancels them, it may start the next release a few minutes before the new checks are done.

## How work is organised

- **Backlog:** [GitHub issues](https://github.com/Bolar66/BOWL/issues), each with a type, a priority and a size. The next goal is a [milestone](https://github.com/Bolar66/BOWL/milestones), now [A game night that just works](https://github.com/Bolar66/BOWL/milestone/2): the game stays in step on real phones, a release does not cut it, and an error leaves a trace.
- **One issue, one branch, one pull request.** The [template](.github/pull_request_template.md) carries the Definition of Done: tests, a browser check, server-side validation, no secrets and updated documentation.
- **Small steps to `main`:** pull requests are squash-merged after CI passes, and `main` is deployed as soon as the same checks have passed there.
- **Decisions** that are expensive to change are written down in [docs/adr](docs/adr/README.md).
- **Bugs that taught something** are in the [bug diary](docs/bug-diary.md): what went wrong, how it was found and which test stops it now.
- **Measuring:** `cd backend && npm run stats` shows which games are played, with whom and how many are played to the end, and what has broken in browsers (`npm run stats -- 7` for the last week).

## How this was built

BOWL was made together with Claude Code, an AI coding assistant, and the work was divided like this:

- **I decided what to make and why:** the games and their rules, how the app looks, what to do next, and the choice between alternatives when a decision was expensive to change. I also tried the results in the browser and on a phone, played with friends and brought back what did not work.
- **Claude Code wrote most of the code, the tests and the documentation.** I have not reviewed the code line by line.
- **The checks are automatic instead:** types, lint, unit, integration, database and browser tests, CodeQL and `npm audit` run on every pull request. Claude Code also reviewed the whole app as a security specialist, a senior engineer and a team lead, and the findings became [issues](https://github.com/Bolar66/BOWL/issues?q=is%3Aissue).

Not every pull request has been small. The trivia show, for example, came in one that was far too big to review in one sitting. The rule of one issue and one small pull request has been followed since the milestone [A game night that just works](https://github.com/Bolar66/BOWL/milestone/2).

## Licence

The code is under the [MIT licence](LICENSE). The flags, music, sound effects and fonts were made by others and keep their own licences (MIT, CC0 and SIL Open Font License). They are listed with their authors in the app under [About and terms](https://bowl-weur.onrender.com/about).
