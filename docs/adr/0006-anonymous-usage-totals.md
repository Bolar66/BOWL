# 6. Anonymous daily totals instead of analytics

Date: 2026-12-21 · Status: accepted

## Context

Choosing what to build next needs some facts: which game is played, with friends or alone, and whether games are played to the end. The privacy page promises no tracking.

## Decision

The server keeps one number per day and metric in the table `usage_daily`, for example "2026-12-21, flag quiz started solo, 4". The table has no column for a user, room, IP address or device. The totals are read with `npm run stats`, and there is no public page or API for them.

## Alternatives

- **An analytics service.** Ready-made charts, but it sends data about visitors to a third party, and many of them need a consent banner.
- **Counting from the saved games.** Nothing new to store, but the numbers shrink when players delete their accounts, and unfinished quizzes are not saved at all.
- **No numbers.** Simplest, but then priorities are guesses.

## Consequences

- The totals stay correct when accounts are deleted, and there is nothing in them to delete or export for a user.
- They cannot answer questions about people, such as how many players come back the next day. That is a deliberate limit.
- With very few players, someone who knows who was playing could recognise a day's number. The totals are therefore only for the maintainer.
- A failed count is only logged, so statistics can never interrupt a game.
