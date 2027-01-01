# 8. Rooms are saved when the server stops

Date: 2026-12-22 · Status: accepted · Changes the consequences of [record 2](0002-rooms-in-memory.md)

## Context

Rooms live in memory, so every release ended the games that were running. An unexpected error was only logged and the server went on in an unknown state, because stopping it would have ended every game as well.

## Decision

- While the server runs, nothing changes: a room is an object in memory.
- When the server stops, the rooms that somebody is in are written to the table `saved_rooms` in one query. This happens on a release and also after an error that nothing caught, and after such an error the process ends so that it is started again.
- The devices of the players connect again by themselves. The new server takes a room from the table when the first of its players comes back, and deletes the row. What nobody comes back for in 5 minutes is deleted.
- A quiz game is paused over the restart and goes on 1.5 seconds after the last player is back, or after 20 seconds without the missing ones. In rock-paper-scissors the interrupted round starts again.
- On a release the old server tells it to the devices first (`server:updating`). The menus then show that BOWL is being updated until there is a connection again, and a game shows a note instead of a pause.
- What a room waits for is a name and not a function (`games/clock.ts`), so a room is plain data. A version number in each game's `keepRooms` is raised when the shape of a room changes in a way that an old room would break.

## Alternatives

- **Writing every change to the database.** Survives also a sudden power cut, but costs a round trip for every tick and pick, for something that happens a few times a week.
- **Redis.** Survives everything and allows several servers, but is a service to run and pay for.
- **Releasing only when nobody plays.** Needs no code, but an urgent fix would wait for the players, and a crash does not ask.

## Consequences

- In a try-out with two real server processes, a game went on about six seconds after the old server was told to stop.
- The chat of the room is not saved: messages are never written to the database.
- If the process is killed without a warning, the games are lost as before.
- Render sends new connections to the new server for about a minute before it stops the old one. A player whose connection drops during that minute is told that the room was not found, and can come back with the room code when the others have moved.
- A room that was brought back after a crash and is in use at the next crash is not brought back again, so one broken room cannot keep the server down.
- Only one server at a time can still run the games.
