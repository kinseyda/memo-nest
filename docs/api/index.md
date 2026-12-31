# API

MemoNest's API is a **tRPC v11** router defined once in `shared/` and mounted
by the backend at a single HTTP endpoint. This page is the human-readable
guide; the authoritative description is the generated OpenAPI specification:

- [OpenAPI 3.1 specification](/openapi.json)

## Transport

- **Base URL:** the backend, e.g. `http://localhost:3000`.
- **tRPC endpoint:** `POST /trpc/<procedure-path>` (for example
  `/trpc/listJournals` or `/trpc/sync.push`). The OpenAPI spec models one path
  per procedure; clients using the type-safe tRPC client batch requests into
  a single HTTP call.
- **Authentication:** most procedures require a bearer session. The
  SuperTokens SDK attaches an `Authorization: Bearer <accessToken>` header and
  refreshes the session automatically; a manual client must do the same.
  Unauthenticated calls fail with `UNAUTHORIZED`.
- **Responses** are returned in the tRPC envelope: `{ "result": { "data": ... } }`.

A minimal authenticated `curl`:

```bash
curl -X POST http://localhost:3000/trpc/listJournals \
  -H "Authorization: Bearer <accessToken>" \
  -H "Content-Type: application/json"
```

```json
{
	"result": {
		"data": [
			{
				"id": "9f2b...",
				"name": "Daily health",
				"dailyForms": [
					{ "id": "...", "name": "Morning check-in", "groups": [] }
				],
				"quickForms": [
					{ "id": "...", "name": "Quick capture", "groups": [] }
				]
			}
		]
	}
}
```

The tRPC middleware also exposes SuperTokens' own auth routes at `/auth/*`
(signin, signup, refresh, reset), two custom recovery endpoints that live
outside the router (`POST /recovery/codes` and `POST
/recovery/change-password`), and the data export (`GET /export`, see [Export](#export)).
A service endpoint `GET /health` returns `{ "status": "ok" }`.

## Procedures

Grouped by area. The single `sync.manifest` procedure is a query; all
journal/day-record writes are mutations. Full input/output shapes are in the
OpenAPI spec.

### Profile

| Procedure  | Kind  | Notes                                                                                                |
| ---------- | ----- | ---------------------------------------------------------------------------------------------------- |
| `greeting` | query | Public. Returns `{ message }`; accepts an optional `name`. Useful as a no-auth smoke test.           |
| `me`       | query | Current user profile: `id`, `username`, `email`, `fullName`, plus the raw `claims` from the session. |

### Journals

| Procedure             | Kind     | Notes                                                                                                                      |
| --------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------- |
| `storeJournalConfig`  | mutation | Create/update a journal config. Returns `{ path }`. Throws `CONFLICT` if another journal already uses the `name`.          |
| `getJournalConfig`    | query    | One config; `NOT_FOUND` if missing or tombstoned.                                                                          |
| `listJournals`        | query    | All live journals as `{ id, name }`, sorted by name — the list screens need no more; use `getJournalConfig` for the forms. |
| `journalExists`       | query    | Whether journal `id` exists and is not tombstoned.                                                                         |
| `journalExistsByName` | query    | Whether a journal with `name` exists.                                                                                      |
| `deleteJournal`       | mutation | Tombstones every file of the journal (config + all day records) so other devices converge. Returns `{ path }`.             |

### Day records

| Procedure          | Kind     | Notes                                                                                                                                                                                                                                                                                                                |
| ------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storeDayRecord`   | mutation | Replace a whole day record. Returns `{ path }`.                                                                                                                                                                                                                                                                      |
| `storeFormEntry`   | mutation | Merge one form entry into the day's record: a daily entry replaces the entry with the same `formId` or appends for a form not yet filled, while a quick entry appends or replaces the existing entry when its id matches (each carries a `time` of `HH:mm:ss`). Returns the merged record. |
| `getDayRecord`     | query    | One record by journal + date (`YYYY-MM-DD`).                                                                                                                                                                                                                                                                         |
| `listDayRecords`   | query    | Per-day payloads (`fileName`, `id`, `date`, `summary`, `signal`) for a journal. `summary` is the first submitted field marked `summary` in the day's entries, or null; `signal` is that field's tile reading (`value`/`max`) when it carries a rating scale, else null. Pages with optional `cursor`/`limit` (≤ 500) walk back from the newest entry, newest first; without them the full list comes back oldest first. |
| `getDayRecordById` | query    | A record plus its journal config, found by the record's **id**. Pass `journalId` to search only that journal; omit it to search every journal.                                                                                                                                                                       |
| `deleteDayRecord`  | mutation | Tombstones the day's record. Returns the tombstoned path.                                                                                                                                                                                                                                                            |

Journals must exist before their day records can be written; a
`storeDayRecord`/`storeFormEntry` for a missing journal fails with `NOT_FOUND`.
Journal ids and dates are validated by the input schemas (`YYYY-MM-DD`, and
`[a-zA-Z0-9_-]{1,64}` for journals).

### Sync

| Procedure       | Kind     | Notes                                                                                                                                                            |
| --------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sync.manifest` | query    | The full per-path manifest `{ path: { updatedAt, deleted? } }` for the caller.                                                                                   |
| `sync.pull`     | query    | Envelopes newer than the supplied `remoteManifest`. Tombstones are never returned for paths the caller has no record of.                                         |
| `sync.push`     | mutation | Apply pushed envelopes (configs before records, LWW). Returns per-path outcomes: `applied`, `currentUpdatedAt`, `currentDeleted`, or `reason: "journalMissing"`. |

The sync procedures are the raw protocol the mobile device engine uses (see
[Architecture](/architecture/#sync-protocol)). Push items carry any live
envelope: `{ path, updatedAt, deleted?, data? }`; top-level `items` are capped
at 1000 per call.

## Export

`GET /export?format=json-direct` hands back the caller's data set as a ZIP
attachment, either in full or as the metadata subset of journal and form
configurations. It sits outside the tRPC router because the response is a binary
body rather than a tRPC envelope, and so it is absent from the OpenAPI spec. It
authenticates like any other protected route, so a client sends
`Authorization: Bearer <accessToken>` itself.

- `format` (query, required): `json-direct` is the only format. It yields the
  records exactly as the app stores them, in the app's own JSON.
- `scope` (query, optional): `full` (default) exports every journal
  configuration and day record; `metadata` exports only the journal and form
  configurations, with no day records.
- **200:** `application/zip` with a `Content-Disposition` attachment filename of
  `memo-nest-export-<YYYY-MM-DD>.zip` for `full` or
  `memo-nest-metadata-<YYYY-MM-DD>.zip` for `metadata` (UTC date), and a
  `Content-Length`.
- **400:** missing or unknown `format`, or unknown `scope`; **401:** no valid
  session.

The archive holds one `memo-nest/` folder with the caller's journals in the
server's own storage layout — `memo-nest/<journalId>/config.json` plus
`memo-nest/<journalId>/<date>.json` per day record for `full`, and only
`memo-nest/<journalId>/config.json` for `metadata` — so a full export can be
dropped onto a server's data directory verbatim. Sync envelopes are unwrapped to
their payloads, leaving plain JSON, and tombstoned files are left out. Entries
are deflated when that is smaller than the file.

```bash
curl -o export.zip "http://localhost:3000/export?format=json-direct" \
  -H "Authorization: Bearer <accessToken>"
curl -o metadata.zip \
  "http://localhost:3000/export?format=json-direct&scope=metadata" \
  -H "Authorization: Bearer <accessToken>"
```

## Error semantics

- **Validation** failures (`PARSE_ERROR`, `BAD_REQUEST`): malformed input or,
  for `sync.push`, a live payload that does not match its entity schema.
- **`UNAUTHORIZED`**: no valid session (or session attached to a real
  `Bearer` token that the tRPC context could not resolve).
- **`NOT_FOUND`**: a journal, day record, or entry id that does not exist or
  has been tombstoned.
- **`CONFLICT`**: a journal `name` that is already taken.
- **Transport failures** (offline, unreachable host, timeout) never reach the
  server at all: tRPC clients surface them as network errors with no error
  shape and a transport cause, and the frontend treats that case as the offline
  signal. A server reply that is not a tRPC error (a proxy's HTML error page, a
  plain JSON rejection) also lacks a shape but is a failed request, not an
  offline link — see the `isNetworkFailure`/`errorCode` helpers in
  `frontend/src/lib/errors.ts`.

## Consuming the API

Two perfectly normal ways, both type-safe:

- **Remote:** `frontend/src/lib/trpc.ts` builds a `createTRPCClient<AppRouter>`
  over `httpBatchLink` with a 10-second request timeout, sending every procedure
  as POST so large query inputs (the device sync manifest) travel in the body
  instead of the URL; the backend enables method override for query procedures.
  The SuperTokens SDK's fetch patch attaches the auth header automatically.
- **In-process (native offline mode):** `frontend/src/lib/localApi.ts` runs the
  _same_ router against the on-device JSON store and exposes it shaped like a
  tRPC client, so the app's repository layer (`frontend/src/lib/repository.ts`)
  has one code path for both worlds.

## Keeping the spec in sync

`docs/public/openapi.json` is generated from the router and Zod schemas
(`npm run openapi:generate`). If the spec looks stale, it is supposed to be
regenerated automatically — see [Development](/development/#the-openapi-spec-and-git-hooks).
