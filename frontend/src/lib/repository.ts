import { getTrpc, type TrpcClient } from "./trpc";
import { getLocalClient, isNative } from "./localApi";
import { syncEngine } from "./sync";
import { forgetLastJournal } from "./lastJournal";
import { getOfflineAccount } from "./offlineAuth";
import { useConnectivityStore } from "@/stores/connectivity";
import { isNetworkFailure } from "./errors";
import type { MePayload } from "@shared/router";
import type {
	DayRecord,
	DayRecordListItem,
	FormEntry,
	JournalConfiguration,
} from "@shared/types";

// Two deployments, one interface:
// - Native (Capacitor) writes read from the in-process router over the device's
//   JSON-file store, so journaling keeps working fully offline; the sync engine
//   converges that store with the server in the background.
// - The plain web build is a thin client: every call goes straight to the
//   server, with no local cache or outbox.
function client(): TrpcClient {
	if (isNative()) {
		// The on-device caller is exposed with the same .query()/.mutate() shape
		// as the remote client, so the views do not care where they run.
		return getLocalClient();
	}
	return getTrpc();
}

// Native writes land in the local store immediately; flag them as pending so
// the offline banner can report changes that still need a sync (the store
// itself is the durable change log, so nothing is queued or replayed).
async function nativeWrite<T>(operation: () => Promise<T>): Promise<T> {
	if (!isNative()) return operation();
	const value = await operation();
	void syncEngine.noteLocalChange();
	return value;
}

// Converge the local store with the server before any read so edits made
// elsewhere appear; a no-op on the web thin client, which has no store.
async function withSync<T>(readFn: () => Promise<T>): Promise<T> {
	await syncEngine.syncNow();
	return readFn();
}

export function listJournals(): Promise<JournalConfiguration[]> {
	return withSync(() => client().listJournals.query());
}

export function getJournalConfig(input: {
	journalId: string;
}): Promise<JournalConfiguration> {
	return withSync(() => client().getJournalConfig.query(input));
}

export function listDayRecords(input: {
	journalId: string;
}): Promise<DayRecordListItem[]> {
	return withSync(() => client().listDayRecords.query(input));
}

export function getDayRecordById(input: {
	dayRecordId: string;
}): Promise<{ record: DayRecord; journal: JournalConfiguration }> {
	return withSync(() => client().getDayRecordById.query(input));
}

export function getDayRecord(input: {
	journalId: string;
	date: string;
}): Promise<DayRecord> {
	return withSync(() => client().getDayRecord.query(input));
}

export function storeJournalConfig(input: {
	journalId: string;
	config: JournalConfiguration;
}): Promise<{ path: string }> {
	return nativeWrite(() => client().storeJournalConfig.mutate(input));
}

export function storeDayRecord(input: {
	journalId: string;
	dayRecord: DayRecord;
}): Promise<{ path: string }> {
	return nativeWrite(() => client().storeDayRecord.mutate(input));
}

export function storeFormEntry(input: {
	journalId: string;
	date: string;
	entryType: "daily" | "quick";
	formEntry: FormEntry;
}): Promise<DayRecord> {
	return nativeWrite(() => client().storeFormEntry.mutate(input));
}

export function deleteDayRecord(input: {
	dayRecordId: string;
}): Promise<{ path: string }> {
	return nativeWrite(() => client().deleteDayRecord.mutate(input));
}

export function deleteJournal(input: {
	journalId: string;
}): Promise<{ path: string }> {
	return nativeWrite(() => client().deleteJournal.mutate(input));
}

// Deletes the journal on the backing store and returns the surviving list, so
// callers never have to re-sync and filter locally afterwards.
export async function removeJournal(
	journal: JournalConfiguration,
): Promise<JournalConfiguration[]> {
	await deleteJournal({ journalId: journal.id });
	// The journals list resumes into the last opened journal; drop the pointer
	// here so deleting that journal leaves the list on the grid.
	await forgetLastJournal(journal.id);
	return listJournals();
}

// Profile for the header. Online it is the live server profile (which also
// refreshes the offline-account metadata App.vue persists); offline it falls
// back to the non-secret account info cached on this device.
export async function getMe(): Promise<MePayload> {
	const connectivity = useConnectivityStore();
	const account = await getOfflineAccount();
	// A device-local account has no server profile; its cached record is the
	// whole identity, online or not.
	if (account?.kind === "local") {
		return {
			id: account.userId,
			username: account.username,
			email: null,
			fullName: account.displayName,
			claims: { sub: account.userId },
		};
	}
	// Classify the link before deciding: on a backend already known to be
	// unreachable, serve the cached profile immediately instead of waiting out
	// a request timeout. The reachability probe and any later successful
	// request flip this back to a live fetch.
	await connectivity.ready;
	if (!connectivity.isOnline) {
		const account = await getOfflineAccount();
		if (account) {
			return {
				id: account.userId,
				username: account.username,
				email: null,
				fullName: account.displayName,
				claims: { sub: account.userId },
			};
		}
	}
	try {
		const me = await getTrpc().me.query();
		connectivity.markOnline();
		return me;
	} catch (error) {
		if (isNetworkFailure(error)) {
			connectivity.markOffline();
			const account = await getOfflineAccount();
			if (account) {
				return {
					id: account.userId,
					username: account.username,
					email: null,
					fullName: account.displayName,
					claims: { sub: account.userId },
				};
			}
		}
		throw error;
	}
}
