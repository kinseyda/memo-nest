# Architecture

MemoNest is a monorepo of four npm workspaces. This page explains how the
pieces fit together: the runtime topology, the shared data model, the storage
contract, the sync protocol, and the auth model.

## Workspaces

| Workspace   | What lives here                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------- |
| `shared/`   | The tRPC router, Zod schemas, domain types, and the `FileStore` contract — imported by both server and client |
| `backend/`  | Express + tRPC server, SuperTokens init, the disk `FileStore`                                                 |
| `frontend/` | The Vue 3 SPA (web + Capacitor mobile shells)                                                                 |
| `docs/`     | This VitePress site + the OpenAPI generator                                                                   |

The API contract is defined **once** in `shared/` and consumed by both sides:
a tRPC procedure is literally the same function on the server and (for
offline mode) on-device.

## Runtime topology

```
                 ┌──────────────────────────────────────────┐
   Browser ─────►│  frontend (Vite dev / nginx)  :5173/80   │
                 └───────────────┬──────────────────────────┘
                                 │  HTTP + bearer token
                                 ▼
  Mobile (Capacitor)         ┌──────────────────────┐      ┌──────────────────┐
  ┌─────────────────┐        │ backend (Express +   │      │ SuperTokens core │
  │ in-process      │        │ tRPC)      :3000     │─────►│      :3567       │
  │ router (same    │  HTTP  │                      │      └────────┬─────────┘
  │ code from       │◄──────►│ /trpc  /auth  /health│               │
  │ shared/)        │        └──────────┬───────────┘               ▼
  │ deviceStore      │                   │ FileStore           Postgres
  │ (JSON on device) │                   ▼                  (auth state)
  └─────────────────┘          data/<userId>/<journalId>/
                                  config.json + <date>.json
```

There are two shapes of client, and the codebase deliberately supports both:

- **Web — thin client.** Every read and write goes straight to the server
  through tRPC. There is no device store, no outbox, no sync engine.
- **Native (Capacitor) — offline-first.** The device runs the **whole tRPC
  router in-process** against a local JSON-file store. Views talk to one
  consistent repository layer; on native it resolves to the in-process caller,
  on web to the remote client. A background sync engine converges the device
  store with the server (see [Sync protocol](#sync-protocol)).

The frontend never calls two different APIs: a thin manager maps the
client-shaped calls onto whichever backend (in-process router or HTTP) is
active. On native, the router is run under the session's user id, which scopes
the store exactly like the server scopes `data/<userId>/...`.

## Data model

All entities carry a UUID `id`. Each form entry stores the **complete form
configuration it was submitted with**, so a journal stays readable even after
the form is later re-configured. Submissions reference their field by id rather
than duplicating its configuration.

```
JournalConfiguration
├─ name
├─ dailyResetTime           "HH:mm" (optional; default midnight) — the local
│                           time when daily forms move to the next day
├─ dailyForms               FormConfiguration[]
└─ quickForms               FormConfiguration[] (same shape)
    FormConfiguration ── name (labels the form in the chooser)
    └─ groups: FieldGroup[] ── fields: FormFieldConfiguration[]

FormFieldConfiguration (discriminated by type)
├─ text         { id, name, label }
├─ number       { id, name, label }
├─ boolean      { id, name, label }
├─ mood         { id, name, label, max: number }
├─ multiselect  { id, name, label, options: string[] }   (a dropdown)
├─ pillbox      { id, name, label, options: string[] }   (one toggleable
│                                                           pill per option)
├─ medication   { id, name, label,                       (a capsule per
│                 medications: [{ name, startDose,        medication, each with
│                   doseStep, unit }] }                   its own dose stepper)
└─ markdown     { id, name, label }                      (long-form text stored
                                                           as Markdown source)

DayRecord                   (one JSON file per day)
├─ date                    "YYYY-MM-DD"
├─ dailyFormEntries        FormEntry[] (one per form: an entry with the same
│                          formId is replaced, another form's entry appends)
└─ quickFormEntries        QuickFormEntry[] (a new id appends; an existing id
                           is replaced in place so an edit updates that entry)
    QuickFormEntry = FormEntry + time "HH:mm:ss" (local capture time)
    FormEntry ── formConfiguration: FormConfiguration (the layout captured
    │            when the entry was submitted)
    └─ submissions: FieldSubmission[] { id, fieldId, value }
```

### Logical paths

Both the server and the device store agree on the same logical paths, so the
sync protocol needs no path translation — a device's folder tree could be
dropped onto a server's `data/` dir verbatim:

```
{journalId}/config.json     the journal's configuration
{journalId}/{date}.json     the day record for {date}
```

Journal ids are restricted to `[a-zA-Z0-9_-]{1,64}` (path-safe), enforced in
one place (`shared/paths.ts`) and reused by the storage implementations, the
router, and the sync schemas — nothing outside that shape ever touches disk.

## Storage: the FileStore contract

`shared/fileStore.ts` defines a small async interface implemented twice:

- `backend/src/fsStore.ts` (`nodeFsStore`) — JSON envelopes under `DATA_DIR`.
- `frontend/src/lib/capacitorStore.ts` (`deviceStore`) — the same layout under
  the app's private data `memonest/<userId>/...` directory.

```ts
interface FileStore {
	get(userId, path): Promise<StoredEnvelope | undefined>;
	put(userId, path, data): Promise<number>; // write, bump revision
	tombstone(userId, path): Promise<number>; // delete = new revision
	deletePhysical(userId, path): Promise<void>; // remove file after sync confirms
	applyRemote(userId, path, incoming): Promise<ApplyRemoteResult>; // LWW
	scan(userId): Promise<Record<string, ScanEntry>>; // derived manifest
	scanEnvelopes(userId): Promise<Record<string, StoredEnvelope>>; // manifest with payloads
	scanJournalEnvelopes(
		userId,
		journalId,
	): Promise<Record<string, StoredEnvelope>>; // one journal
	scanJournalConfigs(userId): Promise<Record<string, StoredEnvelope>>; // configs only
}
```

The scans differ only in how much they read, and they are ordered by cost.
`scan` needs every path (tombstoning a journal touches all of them);
`scanEnvelopes` adds the payloads for callers that need record contents;
`scanJournalEnvelopes` reads only one journal's files, so browsing a journal's
day records costs the entries shown rather than every file the account holds;
`scanJournalConfigs` reads only `<journalId>/config.json`, because the filename
is fixed by `configPathFor` and the journal ids are the directory names. Listing
journals — the first read of a session — uses the narrowest one, so it costs one
read per journal instead of one per stored file. Reads within a scan run with
bounded concurrency (`shared/concurrency.ts`), which matters most on device
where each one is a Capacitor bridge round trip.

Every stored entity is wrapped in an **envelope**:

```json
{ "updatedAt": 1768462152000, "data": { ... } }        // live record
{ "updatedAt": 1768462200000, "deleted": true }        // tombstone
```

- `updatedAt` is a strictly monotonic revision (`Date.now()` or previous + 1,
  whichever is higher) used for last-write-wins conflict resolution — two
  writes in the same millisecond cannot tie.
- **Deletion is a state change, not a file removal.** A tombstone carries the
  revision at which the delete happened, so a sync diff needs no separate
  bookkeeping document: `scan()` derives the whole picture from the envelope
  headers alone.
- `applyRemote` applies an incoming envelope **only when it is strictly newer**
  than the stored one (LWW) and reports the effective state afterwards, so the
  caller can advance its own copy and stop re-pushing the path.

## Sync protocol

The sync router (`sync.manifest`, `sync.pull`, `sync.push`) is served over
`/trpc` and speaks only in envelopes and manifest maps. A sync run on a
device:

1. **Pull.** Send the device's manifest (`{path: {updatedAt, deleted?}}`), and
   the server returns every envelope the device is missing or has at an older
   revision. A tombstone is **never** handed to a device that has no record of
   the path — otherwise a phantom delete would be fabricated and re-pushed
   forever.
2. **Apply locally.** Each pulled envelope is written through the device store
   (LWW on the device side too).
3. **Push.** Send the local writes the server has not confirmed. Each write adds
   its path to a device-side **dirty set** (persisted, because an in-memory set
   would strand a write made just before the app was killed), and a path leaves
   it as soon as the server returns a result for it — applied or rejected as
   stale. The server applies journal configs before their day records, so a
   journal created offline exists by the time its records arrive. Live payloads
   are validated against their entity schema before being written; a malformed
   one fails the whole push loudly. A record whose journal has not reached the
   server yet is skipped per-item (`journalMissing`) rather than failing — a
   later pull or the config in the same batch converges it. A tombstone pulled
   from another device is queued in the dirty set too, so the same run gets the
   acknowledgement that retires it.
4. **Retire tombstones.** After the server confirms a path is deleted
   (`currentDeleted: true`), the device physically removes the file, double-
   checking the local envelope really is a tombstone first. The server keeps
   the tombstone so other devices still learn about the delete.

Because the server rejects anything stale by LWW, re-sending an envelope it
already holds can never win — so the dirty set, not a full push, is what keeps
the payload proportional to the edits. There is still no ordering, causality, or
per-item protocol state: the store itself is the durable change log, so there is
no separate outbox file either.

### What triggers a sync (native only)

App start into an authenticated screen, sign-in / offline unlock, any local
edit (debounced 500 ms), the network coming back, the app returning to the
foreground, reading through the repository, a 60-second foreground poll, and
tapping the status pill (which always shows the last sync time). Reads never
wait on the network: a device whose store already holds the account's snapshot
serves the read from it immediately and lets convergence run in the background,
so cached data is available even against an unreachable backend. Only a device
with nothing cached blocks on a sync, because the server is its only source.
Transport failures mark the app offline and leave local changes pending;
anything else surfaces as a message in the status pill. A session probe that
would otherwise refresh an expired token over the network with no timeout of its
own is bounded the same way the auth calls are, so a slow link reads as "no
session" instead of stalling a read.

## Auth

Auth is provided by **SuperTokens** (self-hosted core + Postgres) with
sessions exchanged as **bearer headers**. The backend mounts the SuperTokens
`/auth/*` API routes and resolves the request's session into the tRPC context;
`protectedProcedure` (the `isAuthed` middleware) rejects unauthenticated calls
with `UNAUTHORIZED`. The web-js SDK attaches and refreshes the `Authorization`
header automatically; sessions are refreshed on 401s.

Design decisions that shape account management:

- **Username is the identity.** Sign-in and password reset use the username
  (`3–32` chars of letters, numbers, `.`, `_`, `-`). The backend stores it in
  the email-password recipe's "email" field (keeping SuperTokens' own
  identifier constraints) and keeps the real account record in UserMetadata.
- **Email is optional** and used only for password recovery (`EmailPassword`
  reset links) — it is never a sign-in identifier.
- **Recovery codes** are a second, always-available reset path for accounts
  without an email. Ten single-use codes are generated from Settings, each a
  random 12-hex string shown once; only salted SHA-256 hashes are stored,
  compared with constant-time equality. Unknown usernames and wrong codes
  produce the same response so the endpoints cannot enumerate accounts.
- **Offline unlock is not auth.** Native builds cache only non-secret account
  metadata (user id + display strings) and gate offline access with the
  device's own biometrics / PIN / passcode. A session expiring never wipes
  that cache; only an explicit sign-out does.
- **Device-local accounts.** MemoNest is usable with no server at all: on
  offline first use (or by choice) native builds offer a local account — a
  fresh user id generated on the device, the journal store rooted under it,
  access gated by the device lock, and no server ever contacted. Such an
  account appears in Settings as "Local (this device only)", session probing
  and sync are skipped until it is linked, and re-entry is the device unlock.
  From Settings the user can connect a server: the next sign-in or sign-up
  **adopts** the local account by copying its envelopes under the server user
  id (revisions preserved) and retargeting the sync scope, after which normal
  sync converges the data with the server. Recovery is inherently limited: a
  local account has no server-side copy, so a lost device loses its journal.

## Native capabilities

Some features only exist on a device, and are reached through Capacitor
plugins. They are gated on `isNative()` and their plugin is loaded with a
dynamic `import()`, so the plain web build never carries it and the UI simply
omits the feature.

**Daily journal reminder** (`@capacitor/local-notifications`) — a notification
at a fixed local time each day, scheduled from Settings. Design decisions:

- **Local, not push.** The OS scheduler delivers it, so there is no Firebase
  project, no APNs entitlement and no device-token registry. It fires with the
  app closed and the MemoNest server unreachable, which is what a self-hosted,
  offline-first app needs.
- **Device-local, like the theme.** A reminder is only meaningful on the device
  that reminds you, so it lives in Capacitor preferences and never enters the
  FileStore or the sync protocol. Signing out preserves it; the debug factory
  reset clears it, because that wipes the data directory but not device
  preferences.
- **A calendar trigger, not a computed timestamp.** The schedule names an hour
  and minute rather than a `Date`, so the OS re-evaluates it in the device's
  current time zone and the reminder keeps its local time across daylight
  saving and travel.
- **Inexact alarms on purpose.** An exact alarm needs a permission the user can
  revoke, and revoking it makes Android delete every exact-alarm notification the
  app has scheduled. A daily nudge may drift a few minutes; losing it entirely is
  not a trade worth making. `@capacitor/local-notifications` declares
  `SCHEDULE_EXACT_ALARM` in its own manifest, so `AndroidManifest.xml` strips it
  with `tools:node="remove"`.
- **The stored preference is reconciled against the OS.** The two drift apart on
  their own — the permission or the channel can be turned off in system
  settings, and the OS can clear app data — so the app reschedules at boot and on
  every foreground when the preference says enabled but the pending list has
  nothing. An enabled reminder is only persisted once the schedule took, so a
  refused permission cannot leave a toggle claiming to be on.

Android needs a notification channel created before the first notification names
it, a `res/drawable-*/ic_stat_memonest.png` status bar icon (generated by
`scripts/generate_mobile_icons.py`; Android silently substitutes a blank square
without it), and `POST_NOTIFICATIONS` in the manifest — a runtime permission
from API 33, requested when the user first switches the reminder on. iOS needs no
native changes at all: local notifications require no entitlement, and
`UNCalendarNotificationTrigger` is handled entirely by the OS.

Two properties of a Capacitor plugin object shape how it may be called, and both
have bitten this feature:

- **A plugin is a thenable.** Returning one from an `async` function makes the
  runtime try to unwrap it, which fails on the proxy's `then` and escapes the
  caller's `try/catch` because it happens during resolution. Plugin handles are
  handed back inside a plain wrapper object, never across an `async` boundary
  directly.
- **A bridge call can never settle.** If the native side is not there to answer —
  a build whose plugin never registered, a stale install — the promise neither
  resolves nor rejects, so a bare `await` hangs for the lifetime of the screen.
  Every plugin call is bounded by a timeout and reported as its own outcome.
  Without this, a failed read left a settings switch permanently `disabled` and
  a button that silently did nothing, which is indistinguishable from a broken
  build.

## Security model

- **Path safety.** The single `journalPathPattern` plus schema-level regexes
  keep all reads and writes inside `{journalId}/config.json` and
  `{journalId}/{date}.json` — no user input can traverse out of the data
  directory.
- **In transit.** Traffic between the client and the stack should be
  encrypted; put a TLS-terminating reverse proxy in front of compose for
  production. The demo setup is plain HTTP on localhost.
- **At rest.** Journal JSON files are stored **unencrypted**: protect the
  `data/` volume and the device's private app data directory accordingly.
  Account data lives in the auth Postgres volume, not in `data/`.
- **Envelope validation.** Anything written through the API is validated
  against its entity schema server-side; stored files that fail to parse are
  skipped by `scan()` rather than crashing the manifest.

## Conventions that keep it running

- Vue components use the **Options API** (`defineComponent`); shadcn-vue UI
  primitives under `frontend/src/components/ui/` are generated and stay
  Composition API.
- Every storage, router, and schema concept is single-sourced in `shared/` so
  the server and the device cannot drift apart.
- The OpenAPI spec at `docs/public/openapi.json` is **generated** from the
  router (see [API](/api/) and [Development](/development/)).
