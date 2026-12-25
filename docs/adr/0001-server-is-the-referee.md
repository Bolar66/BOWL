# 1. The server is the referee

Date: 2026-09-01 · Status: accepted

## Context

Players are on their own devices, and anything sent to a browser can be read with developer tools. In the quizzes and in Rock Paper Scissors, seeing the answer early decides the game.

## Decision

Rules, timers, picks and scores live on the server. A browser sends only its own choice and draws what it is told.

- The other players' hands are sent only at the reveal.
- A quiz question never contains the answer. Flag images have random, temporary addresses instead of country codes.

## Alternatives

- **Browsers calculate the result, server relays messages.** Less server code, but any player could change their pick after seeing the others.

## Consequences

- Cheating by reading or changing browser traffic does not work, except for the file size side channel described in [SECURITY.md](../../SECURITY.md).
- The rules are pure functions on the server, so they can be tested without a browser.
- Every action needs a round trip. That is fine for games with turns measured in seconds, but it would not suit a fast action game.
