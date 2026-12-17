# KPSL-peli

[![CI](https://github.com/Bolar66/kpsl-peli/actions/workflows/ci.yml/badge.svg)](https://github.com/Bolar66/kpsl-peli/actions/workflows/ci.yml)

A mobile-first web app for playing small games with friends in real time. Work in progress; the UI is in Finnish.

## Features

- Games: quiz (Tietovisa), dice games (Noppapelit), rock-paper-scissors and a flag quiz (Lippuvisa)
- Game rooms with real-time play over Socket.IO
- Accounts with login, friend list and chat
- Push notifications (Web Push)
- Password reset by email

## Tech

- **Frontend:** React, TypeScript, Vite
- **Backend:** Node.js, Express 5, Socket.IO, PostgreSQL (`pg`, `node-pg-migrate`), JWT and bcrypt, Nodemailer, web-push
- **Deployment:** Render (`render.yaml`), where the backend also serves the frontend build

## Project structure

```
backend/   Express + Socket.IO server, database migrations
frontend/  React app
render.yaml
```

## Running locally

Requires Node.js 22 and a PostgreSQL database.

```bash
# backend
cd backend
npm install
# set DATABASE_URL and JWT_SECRET (see below)
npm run migrate:up
npm run dev

# frontend (in another terminal)
cd frontend
npm install
npm run dev
```

## Tests

Backend tests use Vitest and need no database or secrets: database calls are mocked.

```bash
cd backend
npm test            # unit tests (flag quiz rules, validation) + Socket.IO integration tests
npm run typecheck   # TypeScript check including tests
```

GitHub Actions (`.github/workflows/ci.yml`) runs the backend type check, tests and build, and the frontend lint and build, on every push and pull request.

### Environment variables (backend)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (required) |
| `JWT_SECRET` | Secret for signing login tokens (required) |
| `PORT`, `NODE_ENV`, `APP_URL` | Server settings and the public URL used in reset links |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Email for password reset |
| `FEEDBACK_EMAIL` | Where player feedback is sent |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push keys |

No secrets are stored in the repository; on Render they are set in the service settings.
