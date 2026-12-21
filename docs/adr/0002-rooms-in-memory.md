# 2. Rooms live in memory, results in PostgreSQL

Date: 2026-09-01 · Status: accepted

## Context

A room lives for minutes and changes several times a second: timers, picks, who is connected. Results, statistics and friends must be kept.

## Decision

A room is an object in the Node.js process. The database is written when a round or a game ends, not on every change.

## Alternatives

- **Room state in PostgreSQL.** Survives a restart, but every tick and pick would be a database round trip, and timers would still need a process.
- **Room state in Redis.** Survives a restart and allows several servers, but adds a service to run and pay for before there is a need.

## Consequences

- The game code is simple and fast, and tests need no database.
- A restart or a deployment ends the games that are running. Finished rounds and games are already saved.
- Only one server instance can run. Rate limit counters have the same limit.
- If the app outgrows one instance, room state has to move out of the process. The room modules of each game (`rooms.ts`) are the place to do it.
