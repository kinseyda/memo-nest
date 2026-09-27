# MemoNest

MemoNest is a journaling app for the web and Android / iOS. It is self-hostable,
or usable entirely on mobile without a server.

The primary goal of MemoNest is to balance convenience and data quality. Many
journaling / mood tracking apps are restrictive of formats, provide limited
export options, or are closed-source. MemoNest is designed to be flexible, open,
extensible, and private. MemoNest will give you your data back in a usable
format, and your data is accessible at all times in a standard format (JSON) on
your device. MemoNest provides simple data views, but the expected use case is
to export your data and analyze it with your own tools.

MemoNest employs a fully structured journaling format. What this means is that
the user can define their own schema for journal entries, and so the form you
are presented with when creating a new entry is based on your schema. There are
two main types of form:

- **Daily** - A single form for each day. Pressing "New Entry" will open the
  same form for the whole day, and you can continue to modify it as the day
  progresses. This is useful for data that you want to update and then confirm
  at the end of the day, such as an overall mood, a summary of the day, whether
  or not you exercised, or the weather.
- **Quick** - A form that can be submitted multiple times per day. Each
  submission is a separate entry, assigned to the day it was submitted. This is
  useful for data where the time of day is important, such as meals, workout
  sessions, symptoms, or mood changes.

## Highlights

- **Offline-first on mobile.** Journal data lives in a local JSON store on the
  device and syncs with the backend using whole-file, last-write-wins
  convergence. On the web the app is a thin client that talks to the server
  directly.
- **Byob (bring your own backend).** Native builds can point at any MemoNest
  instance, not just the one they were built against — useful for switching
  between a home server and a backup.
- **Auth you control.** Sign-in, sign-up, and password recovery use
  self-hosted SuperTokens core with the app's own screens. Accounts are
  identified by username; an email address is optional and used only for
  password recovery. One-time **recovery codes** work for accounts without an
  email.
- **Plain-file data.** Everything is JSON files you can back up, diff, or
  export. No proprietary database format holds your journal hostage.
- **Cross-platform.** Web browsers, Android, and iOS via Capacitor.

## Tech stack

| Layer       | Technology                                                                             |
| ----------- | -------------------------------------------------------------------------------------- |
| Frontend    | Vue 3, TypeScript, Vite, Tailwind CSS, Pinia                                           |
| Mobile      | Capacitor (Android + iOS wrappers around the Vue build)                                |
| Backend     | Node.js, Express, tRPC server                                                          |
| Type safety | tRPC with Zod validation; one shared router in `shared/`                               |
| Auth        | SuperTokens (email/password), sessions via `supertokens-node`, Postgres for auth state |
| Storage     | Plain JSON files on disk — server `data/` plus an on-device store on mobile            |
| Deploy      | Docker + Docker Compose (multi-stage builds)                                           |
| Tests       | Vitest (backend), Playwright (end-to-end)                                              |

## Project status

MemoNest is early in development. The web app, backend, offline sync, and
mobile shells exist and work; expect changes to core interfaces, schema
defaults, and UI as the project matures. A demo user is seeded with the local
stack so you can try everything immediately.

## Where to go next

- [Getting Started](/getting-started/) — run the app, sign in, configure a journal.
- [Architecture](/architecture/) — how storage, sync, and auth actually work.
- [API](/api/) — the tRPC API surface and the generated OpenAPI specification.
- [Development](/development/) — building, testing, and extending the codebase.
