# Architecture decision records

Each record explains one decision that is expensive to change: the situation, what was chosen, what was left out and what it costs. A record is not edited when the decision changes; a new one replaces it.

Records 1–5 were written on 2026-12-21, after the decisions had been made. The date in each record is when the decision reached the code. The alternatives are described as they look now; they are not minutes of the original discussion.

| # | Decision | Status |
|---|---|---|
| [1](0001-server-is-the-referee.md) | The server is the referee | Accepted |
| [2](0002-rooms-in-memory.md) | Rooms live in memory, results in PostgreSQL | Accepted, changed by 8 |
| [3](0003-separate-frontend-and-api.md) | The frontend and the API are separate services | Accepted |
| [4](0004-token-in-local-storage.md) | Login token in `localStorage`, revocable on the server | Accepted |
| [5](0005-shared-types-and-schemas.md) | Shared message types, checked with zod on the server | Accepted |
| [6](0006-anonymous-usage-totals.md) | Anonymous daily totals instead of analytics | Accepted |
| [7](0007-logins-are-rows-on-the-server.md) | A login is a row on the server | Accepted |
| [8](0008-rooms-are-saved-on-shutdown.md) | Rooms are saved when the server stops | Accepted |
