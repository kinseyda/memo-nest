import { trpc } from "./trpc";
import { useConnectivityStore } from "@/stores/connectivity";
import { syncEngine } from "./sync";
import { isNetworkFailure } from "./errors";
import { applyFormEntry, emptyDayRecord } from "./dayRecordOps";
import {
	deleteDayRecord as cacheDeleteDayRecord,
	deleteDayRecordsForJournal as cacheDeleteDayRecordsForJournal,
	deleteJournal as cacheDeleteJournal,
	getAccountRecord,
	getDayRecord as cacheGetDayRecord,
	getDayRecordById as cacheGetDayRecordById,
	getJournal,
	getJournals as cacheListJournals,
	listDayRecords as cacheListDayRecords,
	putDayRecord,
	putJournal,
	setAccountRecord,
	type CachedJournal,
	type NewOutboxOp,
} from "./db";
import type { MePayload } from "../../../shared/router";
import type {
	DayRecord,
	DayRecordPayload,
	FormEntry,
	JournalConfiguration,
} from "../../../shared/types";

// Thrown when a read has nothing cached and the backend is unreachable. Views
// already render error strings, so this just replaces the raw fetch failure
// with a message that explains why the data is missing.
export class OfflineCacheMissError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "OfflineCacheMissError";
	}
}

// The cache layer stores syncedAt metadata on every entity; strip it before
// handing payloads to the views, which expect the plain shared types.
function stripMeta(journal: CachedJournal): JournalConfiguration {
	const { syncedAt: _syncedAt, ...rest } = journal;
	return rest;
}

async function withOnlineFallback<T>(
	online: () => Promise<T>,
	cached: () => Promise<T>,
): Promise<T> {
	const connectivity = useConnectivityStore();
	if (!connectivity.isOnline) {
		return cached();
	}
	try {
		const value = await online();
		connectivity.markOnline();
		return value;
	} catch (error) {
		if (isNetworkFailure(error)) {
			connectivity.markOffline();
			return cached();
		}
		throw error;
	}
}

// Writes: online goes straight to the backend (fast path, write-through to the
// cache). Offline — or when a request turns out to have no network — the change
// is applied to the local cache immediately and the mutation is queued in the
// outbox for the sync engine, so the UI feels instant and nothing is lost.
async function withSyncWrite<T>(
	op: NewOutboxOp,
	applyLocally: () => Promise<T>,
	online: () => Promise<T>,
): Promise<T> {
	const connectivity = useConnectivityStore();
	if (!connectivity.isOnline) {
		const value = await applyLocally();
		await syncEngine.enqueue(op);
		return value;
	}
	try {
		const value = await online();
		connectivity.markOnline();
		return value;
	} catch (error) {
		if (isNetworkFailure(error)) {
			connectivity.markOffline();
			const value = await applyLocally();
			await syncEngine.enqueue(op);
			return value;
		}
		throw error;
	}
}

export function getMe(): Promise<MePayload> {
	return withOnlineFallback(
		async () => {
			const me = await trpc.me.query();
			await setAccountRecord("me", { me });
			return me;
		},
		async () => {
			const record = await getAccountRecord("me");
			if (record?.me) return record.me;
			throw new OfflineCacheMissError(
				"No signed-in user is cached. Connect to the internet to load your profile.",
			);
		},
	);
}

export function listJournals(): Promise<JournalConfiguration[]> {
	return withOnlineFallback(
		async () => {
			const journals = await trpc.listJournals.query();
			const syncedAt = Date.now();
			await Promise.all(journals.map((j) => putJournal(j, syncedAt)));
			return journals;
		},
		async () => {
			const cached = await cacheListJournals();
			return cached.map(stripMeta);
		},
	);
}

export function getJournalConfig(input: {
	journalId: string;
}): Promise<JournalConfiguration> {
	return withOnlineFallback(
		async () => {
			const config = await trpc.getJournalConfig.query(input);
			await putJournal(config, Date.now());
			return config;
		},
		async () => {
			const cached = await getJournal(input.journalId);
			if (cached) return stripMeta(cached);
			throw new OfflineCacheMissError(
				`Journal ${input.journalId} is not cached locally. Connect to the internet to load it.`,
			);
		},
	);
}

export function listDayRecords(input: {
	journalId: string;
}): Promise<DayRecordPayload[]> {
	return withOnlineFallback(
		async () => trpc.listDayRecords.query(input),
		async () => {
			const cached = await cacheListDayRecords(input.journalId);
			return cached.map((entry) => ({
				fileName: `${entry.date}.json`,
				id: entry.record.id,
			}));
		},
	);
}

export function getDayRecordById(input: {
	dayRecordId: string;
}): Promise<{ record: DayRecord; journal: JournalConfiguration }> {
	return withOnlineFallback(
		async () => {
			const result = await trpc.getDayRecordById.query(input);
			const syncedAt = Date.now();
			await putJournal(result.journal, syncedAt);
			await putDayRecord({
				journalId: result.journal.id,
				date: result.record.date,
				record: result.record,
				syncedAt,
			});
			return result;
		},
		async () => {
			const hit = await cacheGetDayRecordById(input.dayRecordId);
			if (!hit) {
				throw new OfflineCacheMissError(
					`Entry ${input.dayRecordId} is not cached locally. Connect to the internet to load it.`,
				);
			}
			const journal = await getJournal(hit.journalId);
			if (!journal) {
				throw new OfflineCacheMissError(
					`The journal for entry ${input.dayRecordId} is not cached locally. Connect to the internet.`,
				);
			}
			return { record: hit.record, journal: stripMeta(journal) };
		},
	);
}

export function storeJournalConfig(input: {
	journalId: string;
	config: JournalConfiguration;
}): Promise<{ path: string }> {
	return withSyncWrite(
		{ type: "storeJournalConfig", payload: input },
		async () => {
			await putJournal(input.config, Date.now());
			return { path: "" };
		},
		async () => {
			const result = await trpc.storeJournalConfig.mutate(input);
			await putJournal(input.config, Date.now());
			return result;
		},
	);
}

export function deleteJournal(input: {
	journalId: string;
}): Promise<{ path: string }> {
	return withSyncWrite(
		{ type: "deleteJournal", payload: input },
		async () => {
			await cacheDeleteJournal(input.journalId);
			await cacheDeleteDayRecordsForJournal(input.journalId);
			return { path: "" };
		},
		async () => {
			const result = await trpc.deleteJournal.mutate(input);
			await cacheDeleteJournal(input.journalId);
			await cacheDeleteDayRecordsForJournal(input.journalId);
			return result;
		},
	);
}

export function storeFormEntry(input: {
	journalId: string;
	date: string;
	entryType: "daily" | "quick";
	formEntry: FormEntry;
}): Promise<DayRecord> {
	return withSyncWrite(
		{ type: "storeFormEntry", payload: input },
		async () => {
			// Mirror the backend merge so the cache already reflects what the
			// sync engine will produce on the server.
			const existing =
				(await cacheGetDayRecord(input.journalId, input.date))?.record ??
				emptyDayRecord(input.date);
			const merged = applyFormEntry(
				existing,
				input.formEntry,
				input.entryType,
			);
			await putDayRecord({
				journalId: input.journalId,
				date: input.date,
				record: merged,
				syncedAt: Date.now(),
			});
			return merged;
		},
		async () => {
			const record = await trpc.storeFormEntry.mutate(input);
			await putDayRecord({
				journalId: input.journalId,
				date: input.date,
				record,
				syncedAt: Date.now(),
			});
			return record;
		},
	);
}

export function storeDayRecord(input: {
	journalId: string;
	dayRecord: DayRecord;
}): Promise<{ path: string }> {
	return withSyncWrite(
		{ type: "storeDayRecord", payload: input },
		async () => {
			await putDayRecord({
				journalId: input.journalId,
				date: input.dayRecord.date,
				record: input.dayRecord,
				syncedAt: Date.now(),
			});
			return { path: "" };
		},
		async () => {
			const result = await trpc.storeDayRecord.mutate(input);
			await putDayRecord({
				journalId: input.journalId,
				date: input.dayRecord.date,
				record: input.dayRecord,
				syncedAt: Date.now(),
			});
			return result;
		},
	);
}

export function deleteDayRecord(input: {
	dayRecordId: string;
}): Promise<{ path: string }> {
	return withSyncWrite(
		{ type: "deleteDayRecord", payload: input },
		async () => {
			// The record may not be cached (deleting from the list view without
			// ever opening it); the queued op still covers the server side.
			const hit = await cacheGetDayRecordById(input.dayRecordId);
			if (hit) await cacheDeleteDayRecord(hit.journalId, hit.date);
			return { path: "" };
		},
		async () => {
			const result = await trpc.deleteDayRecord.mutate(input);
			const hit = await cacheGetDayRecordById(input.dayRecordId);
			if (hit) await cacheDeleteDayRecord(hit.journalId, hit.date);
			return result;
		},
	);
}