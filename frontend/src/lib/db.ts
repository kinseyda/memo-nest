import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type {
	DayRecord,
	FormEntry,
	JournalConfiguration,
} from "../../../shared/types";
import type { MePayload } from "../../../shared/router";

// Cached entities carry a syncedAt timestamp so the sync engine (later) can
// decide which records need re-pulling, and so reads can stay consistent.
export interface CachedJournal extends JournalConfiguration {
	syncedAt: number;
}

export interface CachedDayRecord {
	journalId: string;
	date: string;
	record: DayRecord;
	syncedAt: number;
}

// Non-secret account metadata permitting offline unlock. The server user id
// plus a couple of display strings are the only thing ever stored, so the
// offline gate never touches credentials.
export interface OfflineAccount {
	userId: string;
	username: string | null;
	displayName: string | null;
	createdAt: number;
}

export interface AccountRecord {
	me?: MePayload;
	lastSyncAt?: number;
	offline?: OfflineAccount;
}

// Queued offline mutations. The union mirrors the backend mutations in
// shared/router.ts; payloads are what the sync engine replays.
export type OutboxOp =
	| {
			type: "storeFormEntry";
			id: string;
			createdAt: number;
			attempts: number;
			payload: {
				journalId: string;
				date: string;
				entryType: "daily" | "quick";
				formEntry: FormEntry;
			};
	  }
	| {
			type: "storeDayRecord";
			id: string;
			createdAt: number;
			attempts: number;
			payload: {
				journalId: string;
				dayRecord: DayRecord;
			};
	  }
	| {
			type: "storeJournalConfig";
			id: string;
			createdAt: number;
			attempts: number;
			payload: {
				journalId: string;
				config: JournalConfiguration;
			};
	  }
	| {
			type: "deleteDayRecord";
			id: string;
			createdAt: number;
			attempts: number;
			payload: {
				dayRecordId: string;
			};
	  }
	| {
			type: "deleteJournal";
			id: string;
			createdAt: number;
			attempts: number;
			payload: {
				journalId: string;
			};
	  };

export type NewOutboxOp = Omit<OutboxOp, "id" | "createdAt" | "attempts">;

interface MemoNestDB extends DBSchema {
	// Mirror of the server's data/<userId>/<journalId>/config.json files.
	journals: {
		key: string;
		value: CachedJournal;
	};
	// Mirror of data/<userId>/<journalId>/<date>.json files. The composite
	// key [journalId, date] matches the single-record-per-day layout.
	dayRecords: {
		key: [string, string];
		value: CachedDayRecord;
		indexes: {
			"by-journal": string;
			"by-id": string;
		};
	};
	// Pending offline mutations, replayed in FIFO order by the sync engine.
	outbox: {
		key: string;
		value: OutboxOp;
	};
	// Per-user metadata: cached profile, last sync time, offline-unlock state.
	account: {
		key: string;
		value: AccountRecord & { key: string };
	};
}

const DB_NAME = "memonest";
const DB_VERSION = 1;

// Early-development policy: schema changes are shipped by bumping DB_VERSION,
// which wipes and rebuilds the store. No migration path is maintained (and
// none should be added) until the schema is stable.

let dbPromise: Promise<IDBPDatabase<MemoNestDB>> | null = null;

// IndexedDB's structured clone cannot clone Vue reactive proxies, which leak
// into payloads whenever they're built from component `data()` (e.g. a span of
// `fieldConfig` inside a form entry). Persist a plain JSON value instead so the
// stored object is always cloneable — and reading it back never serves a live
// snapshot of form state.
function toPlainDeep<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

export function getDB(): Promise<IDBPDatabase<MemoNestDB>> {
	if (!dbPromise) {
		dbPromise = openDB<MemoNestDB>(DB_NAME, DB_VERSION, {
			upgrade(db) {
				db.createObjectStore("journals", { keyPath: "id" });
				const dayRecords = db.createObjectStore("dayRecords", {
					keyPath: ["journalId", "date"],
				});
				dayRecords.createIndex("by-journal", "journalId");
				dayRecords.createIndex("by-id", "id");
				db.createObjectStore("outbox", { keyPath: "id" });
				db.createObjectStore("account", { keyPath: "key" });
			},
		});
	}
	return dbPromise;
}

export async function putJournal(
	config: JournalConfiguration,
	syncedAt: number,
): Promise<void> {
	const db = await getDB();
	await db.put("journals", toPlainDeep({ ...config, syncedAt }));
}

export async function getJournal(
	id: string,
): Promise<CachedJournal | undefined> {
	const db = await getDB();
	return db.get("journals", id);
}

export async function getJournals(): Promise<CachedJournal[]> {
	const db = await getDB();
	return db.getAll("journals");
}

export async function deleteJournal(id: string): Promise<void> {
	const db = await getDB();
	await db.delete("journals", id);
}

export async function putDayRecord(entry: CachedDayRecord): Promise<void> {
	const db = await getDB();
	await db.put("dayRecords", toPlainDeep(entry));
}

export async function getDayRecord(
	journalId: string,
	date: string,
): Promise<CachedDayRecord | undefined> {
	const db = await getDB();
	return db.get("dayRecords", [journalId, date]);
}

export async function listDayRecords(
	journalId: string,
): Promise<CachedDayRecord[]> {
	const db = await getDB();
	return db.getAllFromIndex("dayRecords", "by-journal", journalId);
}

export async function getDayRecordById(
	id: string,
): Promise<CachedDayRecord | undefined> {
	const db = await getDB();
	return db.getFromIndex("dayRecords", "by-id", id);
}

export async function deleteDayRecord(
	journalId: string,
	date: string,
): Promise<void> {
	const db = await getDB();
	await db.delete("dayRecords", [journalId, date]);
}

export async function deleteDayRecordsForJournal(
	journalId: string,
): Promise<void> {
	const db = await getDB();
	const entries = await db.getAllFromIndex(
		"dayRecords",
		"by-journal",
		journalId,
	);
	const tx = db.transaction("dayRecords", "readwrite");
	await Promise.all(
		entries.map((entry) => tx.store.delete([entry.journalId, entry.date])),
	);
	await tx.done;
}

export async function enqueueOutbox(op: OutboxOp): Promise<void> {
	const db = await getDB();
	await db.put("outbox", toPlainDeep(op));
}

export async function listOutbox(): Promise<OutboxOp[]> {
	const db = await getDB();
	const ops = await db.getAll("outbox");
	// FIFO replay order — createdAt is authoritative, not the UUID key.
	return ops.sort((a, b) => a.createdAt - b.createdAt);
}

export async function removeOutbox(id: string): Promise<void> {
	const db = await getDB();
	await db.delete("outbox", id);
}

export async function bumpOutboxAttempts(id: string): Promise<void> {
	const db = await getDB();
	const tx = db.transaction("outbox", "readwrite");
	const current = await tx.store.get(id);
	if (current) {
		await tx.store.put({ ...current, attempts: current.attempts + 1 });
	}
	await tx.done;
}

export async function getAccountRecord(
	key: string,
): Promise<AccountRecord | undefined> {
	const db = await getDB();
	return db.get("account", key);
}

export async function setAccountRecord(
	key: string,
	value: AccountRecord,
): Promise<void> {
	const db = await getDB();
	await db.put("account", toPlainDeep({ ...value, key }));
}