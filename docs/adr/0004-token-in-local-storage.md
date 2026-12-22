# 4. Login token in `localStorage`, revocable on the server

Date: 2026-12-18, lifetime shortened 2026-12-21 · Status: accepted, lifetime and logging out changed by [record 7](0007-logins-are-rows-on-the-server.md)

## Context

The frontend and the API are on different `onrender.com` subdomains (see [record 3](0003-separate-frontend-and-api.md)). That domain is on the Public Suffix List, so browsers treat the two as unrelated sites, and Safari blocks cookies between them.

## Decision

The login is a signed token (JWT) in `localStorage`, sent in the `Authorization` header. Because JavaScript can read it, the damage from a leak is limited:

- A strict Content Security Policy allows only the app's own scripts.
- The token lasts 7 days and is renewed while the app is used.
- Each user has a token version in the database. Changing or resetting the password raises it, which ends every other login and closes their sockets.
- Changing the e-mail address and deleting the account ask for the password again.

## Alternatives

- **`HttpOnly` cookie.** JavaScript could not read the token, but it would need a shared custom domain and CSRF protection.
- **A token without a server check.** Saves a query per request, but a stolen token could not be revoked.

## Consequences

- There is no CSRF risk, because the browser never attaches the token by itself.
- A successful script injection could still read the token, so the Content Security Policy must stay strict. A unit test checks that it has no `unsafe-inline` or `unsafe-eval`.
- With a custom domain, a cookie would be worth a new record.
