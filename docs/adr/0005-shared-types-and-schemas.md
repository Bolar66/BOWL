# 5. Shared message types, checked with zod on the server

Date: 2026-12-21 · Status: accepted

## Context

The browser and the server each had their own copy of the rule table, the setting limits and the shape of every socket message. A change to one side could break the other without any error until someone played.

TypeScript types alone are not enough, because they do not exist at run time: anyone can send the server anything.

## Decision

- [`shared/`](../../shared) holds the rules, limits and types of the messages that browsers send. Both apps compile it, and it has no dependencies.
- The server parses every incoming socket message with a zod schema before its handler runs. The compiler checks that each schema matches the shared type.

## Alternatives

- **An npm workspace package.** Cleaner imports, but more build setup than three files need.
- **Generating types from the schemas.** One definition instead of two, but the browser would depend on zod's types and the shared code on a library.

## Consequences

- Renaming a message or a field on one side is a compile error on the other.
- A malformed message is dropped before it reaches game code.
- Messages from the server to the browser are not typed this way yet.
