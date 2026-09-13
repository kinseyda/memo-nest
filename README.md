# MemoNest

MemoNest is a self-hostable journaling application for the **web and mobile
devices**. Log information such as your mood, activities, thoughts, medications,
sleep quality, and anything else you care to track — daily. Categories and field
types are fully customizable, the app works **offline** and syncs when a
connection is available, and data is displayed on a grid of day-squares that you
can arrange by month.

## Features

- **Daily form** — a form per day that you can edit at any point; it resets clean
  when the next day rolls around.
- **Quick form** — a blank form every time it opens; submissions are associated
  with the day they were submitted.
- **Customizable data model** — daily and quick forms are composed of groups of
  groups of fields (no deeper nesting), with multiple field types (boolean,
  text, numeric, and picker variants such as multi-select, word cloud, or
  dropdown).
- **Grid view** — each day is a square; see daily form and quick-form submissions
  per day and edit them in place.
- **Offline-first** — the frontend caches changes locally (IndexedDB) and syncs
  with the backend when online.
- **Self-hosted** — runs entirely in Docker; no third-party hosting services.
- **Auth via SuperTokens** — hosted auth APIs + custom sign-in/register pages.
- **Exportable data** — data is stored as plain JSON files, easy to back up or
  move elsewhere.
- **Cross-platform** — web browsers, Android, and iOS via Capacitor.

---

## Tech Stack

| Layer      | Technology |
| ---------- | ---------- |
| Frontend   | Vue 3, TypeScript, Vite, Tailwind CSS |
| Mobile     | Capacitor (Android + iOS wrappers around the Vue build) |
| Backend    | Node.js, Express, tRPC server |
| Type safety| tRPC with Zod validation, shared router + types in a `shared` workspace |
| Auth       | SuperTokens (email/password), Postgres for auth state, bearer-header sessions via `supertokens-node` |
| Storage    | Plain JSON files on disk (`data/`), separated per user |
| Deploy     | Docker + docker compose (multi-stage builds) |
| Tests      | Vitest (backend), Playwright (end-to-end) |

The client and server use **tRPC** for fully type-safe API calls — the router is
defined once in `shared/` and consumed by both sides. Authentication uses
**SuperTokens** as a self-hosted auth service; the backend verifies sessions and
exposes the auth APIs at `/auth`, while the frontend renders the sign-in,
sign-up, and password-reset pages itself (styled with the app's design system).
Sessions are exchanged as bearer tokens, which the frontend attaches to tRPC
requests automatically.

---

## Project Structure

```
.
├── backend/            # Express + tRPC API server
│   ├── src/
│   │   ├── index.ts    # entry point (HTTP server bootstrap + demo-user seed)
│   │   ├── app.ts      # express app, CORS, SuperTokens middleware, /trpc and /health routes
│   │   ├── auth.ts     # SuperTokens init + session→user resolution
│   │   └── trpc.ts     # tRPC context (resolves the bearer session)
│   └── test/           # Vitest unit/integration tests
│
├── frontend/           # Vue 3 single-page app (web + Capacitor mobile)
│   ├── src/
│   │   ├── App.vue     # root component (session-gated layout)
│   │   ├── components/views/   # includes the custom auth pages
│   │   └── lib/
│   │       ├── auth.ts # supertokens-web-js init + auth API wrappers
│   │       └── trpc.ts # typed tRPC client (auth header attached automatically)
│   ├── android/        # generated Capacitor Android project
│   ├── ios/            # generated Capacitor iOS project
│   ├── capacitor.config.ts
│   ├── .env.android    # Android build env (emulator host: 10.0.2.2)
│   ├── .env.ios        # iOS build env (simulator host: localhost)
│   └── vite.config.ts
│
├── shared/             # tRPC router, context types, and Zod schemas
│   ├── router.ts       # appRouter definition
│   └── trpc.ts         # tRPC init + protected/public procedures
│
├── e2e/                # Playwright end-to-end tests (auth flows)
│   ├── auth.spec.ts
│   └── stack-up.mjs    # boots the Docker stack before tests
│
├── data/               # runtime JSON data storage (gitignored)
├── docker-compose.yml  # backend + frontend + supertokens + supertokens-db
└── package.json        # npm workspaces root (shared, backend, frontend)
```

---

## Prerequisites

- **Docker** with Docker Compose (v2) — required for the full stack and for local
  development against SuperTokens.
- **Node.js 22+** and **npm** — for running the app outside Docker and for mobile
  builds.
- **Mobile only:**
  - **Android:** Android Studio / Android SDK (min SDK 24, target/compile SDK 36)
    and a JDK.
  - **iOS:** macOS with Xcode.

---

## Running the App

### 1. Full stack with Docker Compose (recommended)

```bash
docker compose up --build
```

This brings up four services:

| Service         | URL                   | Notes |
| --------------- | --------------------- | ----- |
| Frontend        | http://localhost:5173 | Vite dev server (hot reload) |
| Backend API     | http://localhost:3000 | tRPC at `/trpc`, health at `/health` |
| SuperTokens core| http://localhost:3567 | Auth APIs are exposed by the backend at `/auth` |
| SuperTokens DB  | internal (Postgres 17) | Auth state only |

**Sign in with the seeded demo user:**

- Username: `demo`
- Email: `demo@memo-nest.local` (optional; used only for password recovery)
- Password: `demopassword1`

The backend seeds this demo user into SuperTokens on startup (disable with
`SEED_DEMO_USER=0`). Override the credentials with `SUPERTOKENS_DEMO_USERNAME` /
`SUPERTOKENS_DEMO_EMAIL` / `SUPERTOKENS_DEMO_PASSWORD`.

Accounts are identified by a **username**; their email address is optional and
is used only for password recovery. Sign-in and password reset always use the
username. Accounts without an email can recover a forgotten password with
**recovery codes** (one-time codes generated from Account settings), which work
for every account.

> Data written by the backend is persisted to `./data/` on your host via the
> compose volume mount.

### 2. Manual local development (without the compose frontend/backend services)

You still need the SuperTokens core running for authentication:

```bash
docker compose up -d supertokens
npm install
```

**Backend** (defaults assume SuperTokens core is at `localhost:3567`):

```bash
npm run dev --workspace backend
```

Required environment variables (with defaults):

| Variable                     | Default                          |
| ---------------------------- | -------------------------------- |
| `PORT`                       | `3000`                           |
| `DATA_DIR`                   | `data`                           |
| `SUPERTOKENS_CONNECTION_URI` | `http://localhost:3567`          |
| `SUPERTOKENS_API_DOMAIN`     | `http://localhost:3000`          |
| `SUPERTOKENS_WEBSITE_DOMAIN` | `http://localhost:5173`          |
| `SUPERTOKENS_API_BASE_PATH`  | `/auth`                          |
| `SUPERTOKENS_WEBSITE_BASE_PATH` | `/`                           |
| `SUPERTOKENS_DEMO_USERNAME` | `demo`                          |
| `SUPERTOKENS_DEMO_EMAIL`     | `demo@memo-nest.local`           |
| `SUPERTOKENS_DEMO_PASSWORD`  | `demopassword1`                 |
| `SEED_DEMO_USER`             | seed the demo user (default on)  |

**Frontend**:

```bash
cp frontend/.env.example frontend/.env   # optional; defaults already point at localhost
npm run dev --workspace frontend
```

Open http://localhost:5173. The Vite dev server proxies nothing — the frontend
calls the backend directly via `VITE_BACKEND_URL`.

Frontend environment variables (`frontend/.env`):

| Variable           | Default                 |
| ------------------ | ----------------------- |
| `VITE_BACKEND_URL` | `http://localhost:3000` |

In development the password-reset email is not actually sent; the reset link is
printed to the backend console instead.

### 3. Production build

- **Backend:** the `backend/Dockerfile` ships a production stage that compiles
  TypeScript and runs `node dist/backend/src/index.js` on port `3000`.
- **Frontend:** the `frontend/Dockerfile` has a production stage that builds the
  Vite bundle and serves it with **nginx** on port `80`. The backend URL is baked
  in at build time via the `VITE_BACKEND_URL` build arg, and nginx falls back to
  `index.html` so emailed reset links (`/reset-password?token=…`) reach the app.

To build a production image locally:

```bash
docker build -f frontend/Dockerfile --target build -t memonest-frontend .
docker build -f backend/Dockerfile --target build -t memonest-backend .
```

---

## Mobile (Capacitor)

The Vue app is wrapped with **Capacitor** for Android and iOS. The generated
platform projects live in `frontend/android/` and `frontend/ios/`.

> **Important:** the backend must be reachable from the device or emulator. The
> platform-specific Vite env files select the right host:
> - `frontend/.env.android` → `http://10.0.2.2` (the Android emulator's alias for
>   the host machine's loopback)
> - `frontend/.env.ios` → `http://localhost` (the iOS Simulator shares the host
>   network)

### 1. Start the backend stack

The app needs the backend and SuperTokens running on your host machine (so the
device can reach them):

```bash
docker compose up -d
```

### 2. Install and sync

```bash
npm install
```

**Android:**

```bash
npm run sync:android
```

This runs `vite build --mode android` (picking up `.env.android`) and copies the
bundle into the Android project.

- Run in the Android emulator: `npx cap run android`
- Or open `frontend/android` in **Android Studio** and press Run.
- The emulator reaches the host stack through `10.0.2.2`.

**iOS (macOS only):**

```bash
npm run sync:ios
```

This runs `vite build --mode ios` (picking up `.env.ios`) and copies the bundle
into the iOS project.

- Run in the iOS Simulator: `npx cap run ios`
- Or open `frontend/ios/App/App.xcodeproj` in **Xcode** and press Run.
- The simulator reaches the host stack through `localhost`.

### 3. Physical device

Replace the host addresses in the platform env files with your machine's LAN IP
and re-sync:

```bash
# frontend/.env.android  -> VITE_BACKEND_URL=http://<LAN-IP>:3000
# frontend/.env.ios      -> same, with <LAN-IP>
```

Then rebuild and re-sync with `npm run sync:android` / `npm run sync:ios`.
`capacitor.config.ts` automatically whitelists the backend host parsed from the
platform env files for in-app navigation.

---

## Tests

**Backend unit/integration tests (Vitest):**

```bash
npm test --workspace backend
```

**Type checking:**

```bash
npm run typecheck --workspace backend
npm run typecheck --workspace frontend
```

**End-to-end tests (Playwright):**

```bash
npm run test:e2e
```

The e2e suite auto-starts the Docker stack via `e2e/stack-up.mjs` and exercises
the sign-in, sign-up, and password-reset flows against the seeded demo user in
Chromium. Note that `e2e/playwright.config.ts` targets the frontend at
`http://localhost:5173` and waits for the SuperTokens core, backend, and
frontend to come up.

---

## Data Storage

User data is stored as **plain JSON files** on disk, organized per user:

```
data/<supertokens-user-id>/
  <fileName>.json
```

The directory is controlled by the backend `DATA_DIR` env var (`data` by default,
mounted from the compose volume). Because it is plain JSON, it can be backed up,
inspected, or exported to other formats directly.

Account data (the optional email, recovery-code hashes) is kept out of this
directory: it is stored in the SuperTokens core via the `usermetadata` recipe,
so the auth Postgres volume (named `supertokens-db-data` in `docker-compose.yml`)
holds accounts and sessions, and `data/` holds journal content only.

> Security note: traffic between the client and all services should be encrypted
> in transit (e.g. a reverse proxy terminating TLS in front of the compose stack
> for production use). At rest, data is stored unencrypted in the JSON files, so
> protect the `data/` volume accordingly.

---

## Configuration Reference

| Where        | Variable                     | Purpose                                                      |
| ------------ | ---------------------------- | ------------------------------------------------------------ |
| Backend env  | `PORT`                       | HTTP port for the API (default `3000`)                        |
| Backend env  | `DATA_DIR`                   | Directory for user JSON data (default `data`)                 |
| Backend env  | `SUPERTOKENS_CONNECTION_URI` | SuperTokens core URL (default `http://localhost:3567`)        |
| Backend env  | `SUPERTOKENS_API_DOMAIN`     | Public URL of this backend (default `http://localhost:3000`)  |
| Backend env  | `SUPERTOKENS_WEBSITE_DOMAIN` | Public URL of the frontend (default `http://localhost:5173`)  |
| Backend env  | `SUPERTOKENS_API_BASE_PATH`  | Base path for auth APIs (default `/auth`)                     |
| Backend env  | `SUPERTOKENS_WEBSITE_BASE_PATH` | Base path of the frontend (default `/`)                    |
| Backend env  | `SUPERTOKENS_DEMO_USERNAME` | Demo user username (default `demo`)                          |
| Backend env  | `SUPERTOKENS_DEMO_EMAIL`     | Demo user email (default `demo@memo-nest.local`)             |
| Backend env  | `SUPERTOKENS_DEMO_PASSWORD`  | Demo user password (default `demopassword1`)                 |
| Backend env  | `SEED_DEMO_USER`             | Set to `0` to skip the demo-user seed                         |
| Frontend env | `VITE_BACKEND_URL`           | Backend base URL                                              |
| Compose      | Build arg `VITE_BACKEND_URL` | Baked into the frontend production bundle                     |

---

## License

Released under the **GNU General Public License v3.0**. See [LICENSE](LICENSE).