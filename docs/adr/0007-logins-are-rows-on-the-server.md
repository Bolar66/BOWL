# 7. A login is a row on the server

Date: 2026-12-22 · Status: accepted · Changes the lifetime in [record 4](0004-token-in-local-storage.md)

## Context

A login was only a signed token. Logging out removed it from the device, but a copy still worked, and because a valid token could always be exchanged for a new one, a stolen token could be kept alive for ever. Only changing the password ended it, and a guest has no password.

Guests had the opposite problem. Their token expired after a week without use, and there was no way back to the account.

## Decision

- Each login is a row in the table `sessions`, and the token carries its number. A token whose row is gone is not valid.
- Logging out deletes the row and closes the sockets of that login. Changing the password deletes all rows of the user.
- A login with a password can be renewed until 30 days after it was made. A guest's login lasts 90 days after the last use.

## Alternatives

- **A list of revoked tokens.** Only the exceptions are stored, but the list has to be kept as long as the tokens could live, and it does not limit the renewal.
- **Raising the user's token version when logging out.** Needs no table, but logs out every device.
- **Short access tokens and a separate refresh token.** The usual pattern when an API does not want to ask a database on each request. This server already does, with a one-minute cache.

## Consequences

- Logging out means what it says.
- A player with a password logs in again once a month.
- One more small query per login and minute. With several servers, an ended login could work on another one for up to a minute.
- Tokens made before this have no row. They are exchanged for new ones the next time the app is opened, and the last of them expires a week after the release.
