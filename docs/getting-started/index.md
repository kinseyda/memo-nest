# Getting Started

This page walks you through running MemoNest locally and signing in for the
first time.

## Prerequisites

- **Docker** with Docker Compose v2 — required for the full stack (the
  backing auth service, SuperTokens, must run in Docker even for manual local
  development).
- **Node.js 22+** and **npm** — only for running services outside Docker and
  for mobile builds.
- **Mobile only:** Android Studio / Android SDK (min SDK 24) for Android;
  macOS with Xcode for iOS.

## 1. Run the full stack with Docker Compose

```bash
docker compose -f docker-compose.dev.yml up --build
```

This starts four services and is the fastest way to try everything:

| Service          | URL                     | Notes                                           |
| ---------------- | ----------------------- | ----------------------------------------------- |
| Frontend         | `http://localhost:5173` | Vite dev server (hot reload)                    |
| Backend API      | `http://localhost:3000` | tRPC at `/trpc`, health at `/health`            |
| SuperTokens core | `http://localhost:3567` | auth APIs are exposed by the backend at `/auth` |
| SuperTokens DB   | internal (Postgres 17)  | auth state only                                 |

### Sign in with the demo user

- **Username:** `demo`
- **Email** (optional, used only for password recovery): `demo@memo-nest.local`
- **Password:** `demopassword1`

The demo user is seeded into SuperTokens when the backend starts. You can
disable seeding with `SEED_DEMO_USER=0` and override the credentials with
`SUPERTOKENS_DEMO_USERNAME`, `SUPERTOKENS_DEMO_EMAIL`, and
`SUPERTOKENS_DEMO_PASSWORD`.

> Data the backend writes is persisted to `./data/` on your host through the
> compose volume mount.

## 2. First walkthrough

1. Open `http://localhost:5173` and sign in with `demo` / `demopassword1`.
2. **Config** tab — create a journal (e.g. "Daily health") and give its daily
   and quick forms some groups and fields: a boolean for "Medication taken",
   a multiselect for "Mood", a number for "Hours slept", etc.
3. **Entries** tab — the journal appears in the list. Open it: today's square
   is ready to edit in the grid view; the **+** button opens the daily form (a
   chooser appears once the journal has more than one) or a blank quick form.
4. Try the status pill in the header — it shows the last sync time and forces
   a sync when tapped.

For a mobile deep-dive (offline editing, offline unlock), see the
[Development](/development/) page's mobile section.

## 3. Manual local development (without the compose frontend/backend)

You still need the SuperTokens core running:

```bash
docker compose -f docker-compose.dev.yml up -d supertokens
npm install
```

Run the backend (defaults assume SuperTokens core is at `localhost:3567`):

```bash
npm run dev --workspace backend
```

Run the frontend:

```bash
cp frontend/.env.example frontend/.env   # optional; defaults already point at localhost
npm run dev --workspace frontend
```

Open `http://localhost:5173`. The Vite dev server proxies nothing, so the dev
build calls the backend directly at `VITE_BACKEND_URL`
(`http://localhost:3000` by default).

> In development, when `RESEND_API_KEY` and `EMAIL_FROM` are not set, the
> reset link is printed to the backend console. In production the link is never
> logged; set both variables to send reset emails.

## 4. Accounts, passwords, and recovery

- Accounts are identified by a **username** (`3–32` characters of letters,
  numbers, `.`, `_`, or `-`). Sign-in and password reset always use the
  username.
- An **email address** is optional at sign-up and is used only for password
  recovery.
- Accounts without an email can recover a forgotten password with
  **recovery codes**: one-time codes generated from **Settings**,
  shown exactly once, stored server-side only as salted hashes. They work for
  every account.
- Sign-up is controlled by `SIGNUP_MODE`. In production it defaults to
  `invite`: a new account needs a single-use invite code, and the code is
  required before the account is created. `closed` turns sign-up off entirely;
  `open` allows sign-up without a code (the default outside production).
- Only an admin with server access can create invite codes. Codes live next to
  the journal data and are stored as hashes; the code is printed once:

  ```bash
  # Production (Docker Compose)
  docker compose -f docker-compose.prod.yml exec backend \
    node dist/backend/src/inviteCli.js create "for Sam"
  docker compose -f docker-compose.prod.yml exec backend \
    node dist/backend/src/inviteCli.js list
  docker compose -f docker-compose.prod.yml exec backend \
    node dist/backend/src/inviteCli.js revoke <id>

  # Local development
  npm run invite --workspace backend -- create "for Sam"
  ```

  The sign-up form has an **Invite code** field. A failed sign-up does not use
  the code, so a taken username or weak password can be fixed and retried.
- To send password reset emails, a deployment needs its own Resend account.
  Verify a sending domain (SPF and DKIM DNS records), create a sending-only API
  key limited to that domain, and set `RESEND_API_KEY` and `EMAIL_FROM` on the
  backend. Without these settings, email reset is unavailable and accounts
  must use recovery codes. Resend receives the recipient address and message
  content, including the reset link.

## 5. Production build

Produce production images locally:

```bash
docker build -f frontend/Dockerfile --target build -t memonest-frontend .
docker build -f backend/Dockerfile --target build -t memonest-backend .
```

- The backend image compiles TypeScript and runs the API on port `3000`.
- The frontend image builds the Vite bundle and serves it with unprivileged
  nginx on the port from `MEMONEST_PORT`, which defaults to `8080`. The port
  must be above `1024` because nginx runs as a non-root user. The web app calls
  the backend on the same origin that served it, and nginx forwards the API
  paths to the backend, so the image works on any domain without a rebuild and
  on any port without changing the image. nginx falls back to `index.html` so
  emailed reset links (`/#/reset-password?token=...`) reach the app.

For a production deployment put a reverse proxy in front of the compose stack
and terminate TLS there; see the security notes in
[Architecture](/architecture/).

## Configuration reference

### Backend (environment variables)

| Variable                        | Default                 | Purpose                               |
| ------------------------------- | ----------------------- | ------------------------------------- |
| `PORT`                          | `3000`                  | HTTP port for the API                 |
| `DATA_DIR`                      | `data`                  | Directory for user JSON data          |
| `SUPERTOKENS_CONNECTION_URI`    | `http://localhost:3567` | SuperTokens core URL                  |
| `SUPERTOKENS_API_DOMAIN`        | `http://localhost:3000` | Public URL of this backend            |
| `SUPERTOKENS_WEBSITE_DOMAIN`    | `http://localhost:5173` | Public URL of the frontend            |
| `SUPERTOKENS_API_BASE_PATH`     | `/auth`                 | Base path for auth APIs               |
| `SUPERTOKENS_WEBSITE_BASE_PATH` | `/`                     | Base path of the frontend             |
| `CORS_ORIGINS`                  | unset                   | Extra allowed browser origins, comma separated; the public site and native app origins are always allowed |
| `SUPERTOKENS_DEMO_USERNAME`     | `demo`                  | Demo user username                    |
| `SUPERTOKENS_DEMO_EMAIL`        | `demo@memo-nest.local`  | Demo user email                       |
| `SUPERTOKENS_DEMO_PASSWORD`     | `demopassword1`         | Demo user password                    |
| `SEED_DEMO_USER`                | on                      | Set to `0` to skip the demo-user seed |
| `RESEND_API_KEY`                | unset                   | Resend API key for reset emails       |
| `EMAIL_FROM`                    | unset                   | Verified sender for reset emails      |
| `SIGNUP_MODE`                   | `invite` in production  | `open`, `invite`, or `closed`         |

### Frontend (`frontend/.env`)

| Variable           | Default                 | Purpose          |
| ------------------ | ----------------------- | ---------------- |
| `VITE_BACKEND_URL` | `http://localhost:3000` | Backend base URL |

In Docker Compose the same variable is set on the container for the dev
server. Production web builds ignore it and use the page's own origin. Native
builds bake it into the bundle from the platform env files.

### Frontend container (`docker-compose.prod.yml`)

| Variable                 | Default     | Purpose                                                       |
| ------------------------ | ----------- | ------------------------------------------------------------- |
| `MEMONEST_BIND_ADDRESS`  | `127.0.0.1` | Host address for the published frontend port                  |
| `MEMONEST_PORT`          | `8080`      | Container nginx port, host port, and healthcheck port         |

Set `MEMONEST_PORT` above `1024`, and point your reverse proxy at the same
port. See `production.env.example` and `deploy/nginx/memonest.conf.example`.

## Data and backups

User data lives in `data/` (configurable with `DATA_DIR`) as plain JSON,
organized per user and then per journal — back it up with anything that copies
files. See [Architecture](/architecture/) for the exact layout. On mobile, the
device mirrors that layout under its private data `memonest/` directory for
offline reading.
