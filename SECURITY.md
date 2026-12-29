# Security

BOWL is a small hobby project, but it handles real accounts (passwords, e-mail addresses, push subscriptions) and accepts input from anyone on the internet. This document describes the threat model, the protections in the code, and the known limitations that were accepted on purpose.

To report a vulnerability, open a private security advisory on GitHub (Security → Report a vulnerability) instead of a public issue.

## Threat model

| Asset | Threat | Main protection |
|---|---|---|
| Accounts | Password guessing, credential stuffing | bcrypt (cost 12), per-IP and per-account rate limits |
| Accounts | Stolen login token (XSS, shared device) | Content Security Policy, token revocation, re-authentication for sensitive changes |
| Accounts | Password reset abuse | Server-configured link origin, hashed single-use tokens, constant response |
| Server | Server-side request forgery via push subscriptions | Allowlist of browser push services |
| Server | Resource exhaustion | Request size limits, socket message size limit, event rate limits |
| Database | SQL injection | Parameterized queries only |
| Other players | Impersonation, cheating | Username rules, server-authoritative game logic |

Out of scope: attacks that require control of the hosting provider (Render, Neon, Cloudflare) or of a player's device.

## Protections

### Authentication and sessions
- Passwords are hashed with **bcrypt, cost 12** ([`auth/passwords.ts`](backend/src/auth/passwords.ts)). Hashes made with the older cost 10 are upgraded at the next login.
- Login does the same amount of work whether the user exists or not (dummy hash), so response time does not reveal which usernames exist.
- Logins are **JWTs signed with HS256**, and the algorithm is pinned on verification (no `alg: none` or algorithm confusion) ([`auth/tokens.ts`](backend/src/auth/tokens.ts)).
- Every login is a **row in the `sessions` table**, and its token carries the number of the row. **Logging out deletes the row**: the token and every copy of it stop working at once, and the open sockets of that login are closed. The user's other devices stay signed in.
- A token is valid for **7 days**. The app exchanges a token that is more than a day old for a fresh one (`POST /api/auth/refresh`), so an active user stays signed in, but only until **30 days** after the login: then the password is asked again. A stolen token can therefore be renewed for 30 days at most, and it stops earlier if the owner logs out on that device or changes the password. Sockets read the current token on each (re)connect, so a refresh does not interrupt a running game.
- A **guest** has no password to come back with, so a guest's token is valid for **90 days** after the last use and has no other limit. A guest account holds only a name and game statistics. When the 90 days have passed, nobody can log in to it any more, and an hourly job deletes the account ([`auth/guests.ts`](backend/src/auth/guests.ts)). Accounts with a password are never deleted by the server.
- Every token carries a **version number**. Changing or resetting the password increments the user's `token_version`, which invalidates all existing tokens immediately, ends all logins and disconnects the user's open sockets. Tokens of deleted users are rejected.
- Tokens are sent in the `Authorization` header, never in cookies, so the API is not exposed to CSRF, and the WebSocket server is not exposed to cross-site WebSocket hijacking.
- New passwords follow **NIST SP 800-63B**: at least 8 characters, not one of the common leaked passwords bundled with the app (also with digits or symbols appended, e.g. `salasana2026!`), not trivial (`aaaaaaaa`, `12345678`) and not the username ([`auth/commonPasswords.ts`](backend/src/auth/commonPasswords.ts)). There are no composition rules, and the list is checked locally, so passwords are never sent to an outside service. Existing shorter passwords still work for login.
- Changing the e-mail address and deleting the account require the **current password**. Without this, a stolen token could set the attacker's e-mail address and take the account over through password reset.

### E-mail verification
- A new e-mail address is not attached to the account until the owner opens a **verification link** ([`auth/emailVerification.ts`](backend/src/auth/emailVerification.ts)). Until then the old address stays in use, and password reset only ever goes to a verified address.
- Registration and the profile never reveal whether an address already belongs to another account: the response and the "waiting for verification" state look the same. If the address is taken, its owner gets a notice instead, and no link is sent to anyone.
- Verification tokens work like reset tokens: 256-bit random, stored as a SHA-256 hash, valid for 24 hours, consumed by a single atomic `DELETE … RETURNING`. Unverified addresses are deleted after they expire.
- One user can trigger at most one e-mail per minute, and one address gets at most five confirmation messages a day from all accounts together, so the feature cannot be used to flood someone else's inbox.

### Password reset
- Reset tokens are 256-bit random values. Only their SHA-256 hash is stored, they expire in one hour, and they are single-use.
- Checking and consuming the token is a **single atomic `UPDATE … RETURNING`**, so two parallel requests cannot both use the same link.
- The link origin comes from server configuration (`APP_URL` / `FRONTEND_URL`), never from the request's `Origin` or `Host` header (prevents reset-link poisoning).
- `/forgot` responds before looking anything up, so neither the response nor its timing reveals whether an account or e-mail exists.
- One account gets at most one reset link a minute and five a day, whoever asks for them ([`auth/mailLimit.ts`](backend/src/auth/mailLimit.ts)). The same limits apply to confirmation links. One IP address (or IPv6 network) can cause at most 20 messages a day, and all accounts together at most 200, so nobody can use up the mail service and silence the alerts.
- A new request does not cancel the links sent before, so nobody can cancel another person's link. Using one of them ends them all, and expired ones are deleted.
- Changing or resetting the password also ends every link that was sent before it: the reset links and the confirmation link of a new address. Somebody who knew the old password cannot move the account to an address of their own afterwards. Confirming or removing an address ends the reset links that went to the old one.
- In production, e-mail contents are never written to logs.

### Rate limiting and abuse
- Rate limiting uses the standard `express-rate-limit` library rather than custom code ([`middleware/rateLimit.ts`](backend/src/middleware/rateLimit.ts)): a global cap on the whole API, stricter per-IP limits on authentication, room creation and joining, friend code lookups and feedback, and a per-user limit on actions that verify the current password (so a stolen token cannot be used to guess it). IPv6 clients are grouped by subnet. The client IP is taken from Cloudflare's `CF-Connecting-IP`, which clients cannot spoof, instead of the client-extendable `X-Forwarded-For` chain.
- Per-account lockout after 10 failed logins in 15 minutes ([`middleware/loginGuard.ts`](backend/src/middleware/loginGuard.ts)). This blocks distributed guessing against one account. The trade-off is that someone can lock an account for 15 minutes, so the lock is short and never permanent, and a password reset with the link from the e-mail opens it.
- Socket events are rate-limited with a token bucket per connection, and chat has its own stricter bucket per player.
- A player can have **8 connections** at the same time in one game ([`realtime/connectionLimit.ts`](backend/src/realtime/connectionLimit.ts)). When a ninth one is opened, the oldest is closed, so a player who comes back after a break in the network is never locked out.
- **Making rooms** is limited to 30 rooms per user in 10 minutes, all games together ([`realtime/createGuard.ts`](backend/src/realtime/createGuard.ts)). A room takes memory until it has been empty for two minutes, so without a limit one player could fill the memory. A new connection does not reset the limit.
- **Guessing room codes** (4 characters, about a million codes) over the socket connections is limited to 15 different wrong codes per user in 10 minutes ([`realtime/joinGuard.ts`](backend/src/realtime/joinGuard.ts)). All games share the limit, and a new connection does not reset it. When it is full, the answer no longer tells whether a room exists, and the connection is closed. Repeating the same code (a reload or a reconnect) is not counted, and a player who is already in a room can always return to it. Other rock-paper-scissors events answer an outsider as if the room did not exist.
- JSON bodies are limited to 16 KB (700 KB only for profile pictures). Socket messages are limited to 16 KB.
- The players of a room get only the **address** of each other's profile picture, and the browser fetches the picture from it once ([`routes/pictures.ts`](backend/src/routes/pictures.ts)). An `<img>` cannot send a login token, so the address is the key: it contains a fingerprint of the picture, which cannot be guessed. It stops working when the picture is changed or the account is deleted, and only the browsers that fetched the picture keep it, for a day at most.

### Input validation and output encoding
- All SQL uses parameterized queries. The only dynamic SQL (profile update) builds column names from a fixed list in code.
- Every REST and socket input is type- and range-checked on the server ([`utils/validation.ts`](backend/src/utils/validation.ts)). The client is never trusted.
- Every socket message is parsed with a **zod schema** before its handler runs ([`realtime/schemas.ts`](backend/src/realtime/schemas.ts)). Malformed messages are dropped, and unknown fields never reach the handler. The schemas are bound to the message types the frontend sends ([`shared/socketEvents.ts`](shared/socketEvents.ts)), so they cannot silently drift apart.
- A request with a NUL character is refused before its handler runs, because PostgreSQL does not take the character. Texts inside a saved room are cleaned of it, so one player cannot stop the rooms from being saved over a restart.
- Usernames are NFKC-normalized, limited to letters, digits and `_ - .`, and **may not mix writing systems**. This stops look-alike names such as `Vіlle` (Cyrillic `і`) impersonating `Ville`. Phonetic letters that look like normal Latin letters are rejected too (`Kɑlle` with U+0251 looks like `Kalle`). Usernames with invisible or bidirectional control characters are rejected, including the Hangul fillers that Unicode counts as letters. Login does not check these rules, so older accounts can still log in.
- Bidirectional control characters are stripped from bios and chat, and a message or bio with no visible character is treated as empty. Invisible characters that emoji need (the joiner U+200D, the variation selector U+FE0F) are kept.
- Profile images must be base64 `data:image/(jpeg|png|webp)` URLs, so no markup or `url()` injection is possible.
- React escapes all rendered text. The frontend uses no `dangerouslySetInnerHTML`, `innerHTML` or `eval`.

### Server-side request forgery
- Push subscription endpoints are accepted only for the browser vendors' push services (Google, Mozilla, Microsoft, Apple), over HTTPS on the default port ([`utils/pushEndpoint.ts`](backend/src/utils/pushEndpoint.ts)). Otherwise anyone could make the server send requests to internal addresses such as `169.254.169.254`.

### Browser security
- **Content Security Policy** on the frontend allows only the site's own scripts and connections to the site's own API, with no inline scripts ([`shared/csp.ts`](shared/csp.ts), and the same in [`render.yaml`](render.yaml)). Because the login token lives in `localStorage`, CSP is the main defence against token theft through XSS.
- API responses use `default-src 'none'`, so a document served by the API (e.g. an SVG flag) cannot run scripts. An unknown address gets the same headers and a short JSON answer.
- `X-Frame-Options: DENY` / `frame-ancestors 'none'` (clickjacking), `nosniff`, HSTS, a strict referrer policy, and a permissions policy that denies camera, microphone and location.
- CORS allows only the frontend origin.
- The service worker opens notification links only on the app's own origin.
- The one-time login handoff from the old address passes the token in a URL fragment, which is never sent to servers. It is accepted only when the referrer is the old origin, and it is removed from the address bar immediately.

### Game integrity
- Game logic is **server-authoritative**: picks, answers, scores and timers live on the server. The flag quiz never sends the correct answer before the reveal, and flag images are served under random one-time tokens instead of country codes, and the names that tell the country are taken out of the image files ([`games/flags/image.ts`](backend/src/games/flags/image.ts)). The trivia show sends the clues one at a time and the solution only at the reveal; a hidden chip is told only to the player who hid it.
- **Knockout cups** send the hands of a match when both have picked or the time is up, and the guesses of the watchers when the match begins ([`games/knockout/rooms.ts`](backend/src/games/knockout/rooms.ts)). Before that the others are told only that somebody has picked or guessed.
- **Shuffleboard** takes only the place, the speed and the spin of a throw from the browser, and refuses a throw that no hand could have made. The server counts where the weights stop with the same code as the browsers do ([`shared/shuffleboard.ts`](shared/shuffleboard.ts)).
- **Last Card** tells each player only their own cards, and of the others only how many they have ([`games/lastCard/rooms.ts`](backend/src/games/lastCard/rooms.ts)). The hands are opened when the round ends. The server checks that a thrown card is in the hand and fits, and the others are not told whether a wild +4 was a bluff before somebody doubts it. The deck is shuffled with `crypto.randomInt`.
- **52** sends the hands the same way ([`games/fiftyTwo/rooms.ts`](backend/src/games/fiftyTwo/rooms.ts)). A player who has nothing to tell and one who stays silent on purpose look the same to the others: the same word, the same clock, and an answer after a random wait. The bots get only what a player in their seat would know.
- **Texas Hold’em** sends the two cards of a player only to that player until the hands are opened, and a beaten hand stays hidden ([`games/holdem/rooms.ts`](backend/src/games/holdem/rooms.ts)). The coming shared cards are never sent ahead. The server decides whether a bet is allowed, and the hints are counted on the player's own device from what that player already sees. The chips are only for play: they cannot be bought, moved to the next game or turned into anything.
- **Beat the Bowl** turns the question round: the player can check the server. The bowl sends a SHA-256 seal of its hand before the player picks, and the browser opens it after the round.
- `npm run attack` in the backend folder tries to cheat a server on your own computer and tells which protection stopped each try.
- A **declined friend request** can be sent again after 30 days, and cancelling and asking again sends at most one notification a day ([`db/friendRequests.ts`](backend/src/db/friendRequests.ts)). The one who declined can ask the other at any time.
- Room codes and friend codes use `crypto.randomInt`, not the predictable `Math.random()`.

### Logging and security events
- Logs are **structured JSON** (pino): one line per event with time, level, message and fields, so Render's log view can be filtered by level or event ([`utils/logger.ts`](backend/src/utils/logger.ts)).
- Every HTTP request is logged with method, path, status and duration. Query strings, headers and bodies are never logged, because they can contain tokens and passwords. Fields named `password`, `currentPassword`, `token` or `authorization` are redacted even if they end up in a log object.
- **Security events** are written both to the log (`"security": true`) and to the `security_events` table, because Render's free log history is short ([`security/events.ts`](backend/src/security/events.ts)):
  - failed logins and account lockouts
  - a wrong current password when changing the password or e-mail, or deleting the account (a sign of a stolen token)
  - account creation, password changes, sets and resets, e-mail changes and verifications, account deletion
  - rate limit hits, with the name of the limit
- The client IP is stored only as an **HMAC-SHA-256 hash** with a key derived from the server secret (HKDF). Attempts from one address can be linked, but the address cannot be read or brute-forced from the table.
- A failed login for a username that does not exist is stored without the typed name, because users sometimes type their password into the username field.
- Events are kept for **90 days** and then deleted. They have no foreign key to the user, so the trail survives account deletion for that time.
- Writes to the table are capped (token bucket, burst of 120 and 2 per second), so an attack cannot fill the database. Events over the cap still go to the log, marked `notStored`.

### Usage totals
- The server counts started and finished games and new accounts as one number per day ([`usage/counters.ts`](backend/src/usage/counters.ts)). The table has no column for a user, room, IP address or device, and no API returns it. `npm run stats` reads it in a read-only transaction.

### Alerts
- The maintainer gets an e-mail when something happens clearly more often than in normal play ([`monitoring/alerts.ts`](backend/src/monitoring/alerts.ts)). Within 15 minutes the limits are 30 failed logins, 3 locked accounts, 10 wrong passwords from someone who is logged in, 40 new accounts, 10 hits of a rate limit, 5 errors on the server, or 5 new kinds of errors in browsers.
- One message is sent about security and one about errors in 6 hours at the most. The time of the last one is in the database, so a restart does not reset it.
- The message has only numbers, no usernames or addresses. It needs `ALERT_EMAIL` (or `FEEDBACK_EMAIL`) and working e-mail settings; without them the alert is only in the log.

### Faults in browsers
- An unexpected error in a player's browser is counted on the server ([`monitoring/clientFaults.ts`](backend/src/monitoring/clientFaults.ts)): the message, the file and the position, the page and a rough kind of the device. There is no column for a user, room or IP address.
- The endpoint works without a login, so its input is not trusted. The server removes quoted values, addresses, e-mail addresses and longer numbers from the message, and codes from the address of the page.
- Reports are limited to 20 per IP address in 10 minutes, all together to one in two seconds (a burst of 60), and the table to 300 kinds of faults. Faults are deleted 30 days after they were last seen.

### Supply chain and CI
- CI runs type checks, tests and `npm audit --omit=dev --audit-level=high` on every pull request and every change to `main`.
- **CodeQL** (security-extended queries) scans every pull request, every change to `main`, and the whole code weekly. Its findings were fixed; two false positives (the current-password checks themselves, which user input cannot bypass) were dismissed with a justification.
- **Dependabot** proposes dependency and GitHub Actions updates weekly.
- GitHub Actions are **pinned to commit SHAs** with the version in a comment, because a tag can be moved to point at different code. Dependabot updates the SHA and the comment together.
- The backend is linted with ESLint, typescript-eslint and `eslint-plugin-security`, and `any` is not allowed in production code.
- Workflows run with read-only permissions, and checkout does not persist credentials.
- Secrets live only in Render's environment and the local `backend/.env`, which is git-ignored. Tests never read it.

## When an alert arrives

1. **See what is going on.** In Render's log of the service `kpsl-peli`, search for `security event` or `"level":"error"`. The numbers of the last day are in the database:

   ```sql
   SELECT event, count(*), count(DISTINCT ip_hash) AS addresses, count(DISTINCT username) AS names
     FROM security_events WHERE created_at > now() - interval '1 day' GROUP BY event ORDER BY 2 DESC;
   ```

2. **Failed logins or locked accounts:** the server already slows the guessing down, and an account is locked for a while after 10 wrong passwords. If one account is the target, tell its owner to change the password.
3. **Wrong passwords from someone who is logged in:** a login may have been stolen. `DELETE FROM sessions WHERE user_id = …` ends every login of that account.
4. **New accounts or rate limits:** if the game still works for others, nothing has to be done. If it does not, suspend the service on Render until the traffic ends.
5. **Errors or a crash:** the log has the error, and `npm run stats` lists the errors in browsers. If they began with a release, go back to the previous one on Render (Deploys → Rollback).
6. **If a secret may have leaked,** change it on Render. A new `JWT_SECRET` ends every login, and guests lose their accounts.

## Known limitations

These were considered and accepted for a hobby project of this size:

- **Flag image size side channel.** The URL and the contents of an image do not name the country, but the file size can still identify the flag: only 39 of the 234 flags share their size with another one. A determined cheater could map sizes to countries from browser network tools. Hiding this completely would mean padding every image to the largest flag (~180 KB), which costs far more bandwidth than the threat justifies.
- **Look-alike names.** Mixed-script names are blocked, but a name written entirely in Cyrillic can still resemble a Latin one (e.g. `Васе`). A few Latin letters outside the blocked phonetic ranges also resemble others: the dotless `ı` (U+0131) is allowed because it is a normal Turkish letter, and the click letter `ǀ` (U+01C0) looks like `l`.
- **Some real letters are not accepted in usernames.** The blocked phonetic ranges contain letters of a few living languages, such as the Azerbaijani `ə` and the Hausa `ɓ`.
- **Room codes can still be guessed slowly.** The limit is per user, and one IP address can create up to 30 guest accounts in 15 minutes. The REST route for joining a rock-paper-scissors room has its own limit of 30 requests per minute per IP address. A correct guess only lets someone into a room that is open to new players.
- **Token in `localStorage`.** An `HttpOnly` cookie would hide the token from JavaScript but would require CSRF protection and same-site hosting. Here the frontend and the API are different `onrender.com` subdomains, which is on the Public Suffix List, so browsers treat them as separate sites and Safari would block the cookie. CSP, limited lifetimes and logins that the server can end were chosen instead.
- **Old data waits for the server to wake up.** Expired data is deleted six minutes after the server starts and then every hour ([`db/cleanup.ts`](backend/src/db/cleanup.ts)). The free server sleeps when nobody plays, so the deletion can wait for the next visitor. An expired link or login does not work in the meantime.
- **In-memory rate limits.** Counters reset when the server restarts and are not shared between instances. This is enough for a single Render instance.
- **No multi-factor authentication.**
- **One alert in 6 hours.** The next alert about the same subject waits for 6 hours, so someone who first causes a harmless one gets that time without a new message. The event log still records everything.
- **Quiz randomness.** The flags, the wrong options and their order are drawn with `crypto.randomInt`. The question type, the visual effect and whether the claim in a true-or-false question is true still use `Math.random()`. In theory, observing many questions could let someone predict these, but not which flag comes next. The trivia show draws everything with `crypto.randomInt`.
- **Two trivia contests trust the browser.** In the opening contest the balls to count are sent to the browser, and the reaction time to the green light is measured there, because the network delay would otherwise decide the winner. Cheating wins only the first turn and one chip.
- **The trivia questions are public.** The repository contains the question bank with its answers, so a player who prepares can know them all.
