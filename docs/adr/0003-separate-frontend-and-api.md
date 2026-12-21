# 3. The frontend and the API are separate services

Date: 2026-12-18 · Status: accepted

## Context

The app first ran as one service: Express served both the API and the built frontend. The free service sleeps when nobody uses it and takes about a minute to wake up. A new visitor saw the hosting provider's loading page for that time.

## Decision

The frontend is a static site on a CDN, and the API and Socket.IO server are a service of their own. Both are defined in [`render.yaml`](../../render.yaml).

## Alternatives

- **A paid service that does not sleep.** The simplest fix, but a running cost for a hobby project.
- **Pinging the server to keep it awake.** Works around the free plan instead of fixing what a visitor sees when the server does sleep.

## Consequences

- The page opens at once and shows the app's own waiting screen while the API wakes up.
- The two origins need CORS, and the Content Security Policy must name the API.
- The address changed. The API's old pages forward visitors and move an existing login once.
- The frontend and the API are deployed separately, so for a moment an old page can talk to a new API. Message changes must tolerate that.
