import { getTrpc, type TrpcClient } from "./trpc";
import { getLocalClient } from "./localApi";
import { isNative } from "./platform";
import { syncEngine } from "./sync";
import { forgetLastJournal } from "./lastJournal";
import { forgetLastForm } from "./lastForm";
import { getOfflineAccount } from "./offlineAuth";
import { noteJournalChanged, noteJournalDeleted } from "./journalChanges";
import { useConnectivityStore } from "@/stores/connectivity";
import { isNetworkFailure } from "./errors";
import type { MePayload } from "@shared/router";
import { dayRecordPathFor } from "@shared/paths";
import type {
	DayRecord,
	DayRecordListItem,
	FormEntry,
	JournalConfiguration,
	JournalListItem,
	QuickFormEntry,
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

// Native writes land in the local store immediately; report which paths they
// touched so the sync engine can push exactly those (it never re-sends an
// envelope the server already holds, since last-write-wins would reject it
// anyway). `touched` is derived from the mutation's result — every mutation
// returns its path bar storeFormEntry, which reports the record it merged into.
async function nativeWrite<T>(
	operation: () => Promise<T>,
	touched: (result: T) => readonly string[],
): Promise<T> {
	if (!isNative()) return operation();
	const value = await operation();
	await syncEngine.noteLocalChange(touched(value));
	return value;
}

// Serve the read from the local store, converging with the server in the
// background when a snapshot already exists. Only a device with nothing cached
// waits on a sync, since the server is its only source. The engine's
// prepareRead is the no-op web path and the instant local path with a snapshot.
async function withSync<T>(readFn: () => Promise<T>): Promise<T> {
	await syncEngine.prepareRead();
	return readFn();
}

export function listJournals(): Promise<JournalListItem[]> {
	return withSync(() => client().listJournals.query());
}

export function getJournalConfig(input: {
	journalId: string;
}): Promise<JournalConfiguration> {
	return withSync(() => client().getJournalConfig.query(input));
}

// Only whether the journal still resolves, not its forms: a route guard needs
// that answer alone, and the view it redirects to reads the config itself.
export function journalExists(input: {
	journalId: string;
}): Promise<{ exists: boolean }> {
	return withSync(() => client().journalExists.query(input));
}

export function listDayRecords(input: {
	journalId: string;
	cursor?: string;
	limit?: number;
}): Promise<DayRecordListItem[]> {
	return withSync(() => client().listDayRecords.query(input));
}

// An older continuation page of a list whose first page already converged;
// each page walks back from the cursor into the journal's past. Re-running
// prepareRead per page would pay its directory-listing cost again for no new
// data, while the debounced background flush keeps the store converging
// meanwhile; on web there is no local store, so the paths are identical.
export function listDayRecordsContinued(input: {
	journalId: string;
	cursor: string;
	limit: number;
}): Promise<DayRecordListItem[]> {
	return client().listDayRecords.query(input);
}

// journalId is optional: it only narrows the server's search to one journal
// instead of every day record the user owns. Callers that know which journal
// they are browsing should pass it.
export function getDayRecordById(input: {
	dayRecordId: string;
	journalId?: string;
}): Promise<{ record: DayRecord; journal: JournalConfiguration }> {
	return withSync(() => client().getDayRecordById.query(input));
}

export function getDayRecord(input: {
	journalId: string;
	date: string;
	id?: string;
}): Promise<DayRecord> {
	return withSync(() => client().getDayRecord.query(input));
}

export async function storeJournalConfig(input: {
	journalId: string;
	config: JournalConfiguration;
}): Promise<{ path: string }> {
	const result = await nativeWrite(
		() => client().storeJournalConfig.mutate(input),
		(result) => [result.path],
	);
	noteJournalChanged(input.journalId);
	return result;
}

export function storeDayRecord(input: {
	journalId: string;
	dayRecord: DayRecord;
}): Promise<{ path: string }> {
	return nativeWrite(
		() => client().storeDayRecord.mutate(input),
		(result) => [result.path],
	);
}

export type StoreFormEntryInput =
	| {
			journalId: string;
			date: string;
			entryType: "daily";
			formEntry: FormEntry;
	  }
	| {
			journalId: string;
			date: string;
			entryType: "quick";
			formEntry: QuickFormEntry;
	  };

export function storeFormEntry(input: StoreFormEntryInput): Promise<DayRecord> {
	return nativeWrite(
		() => client().storeFormEntry.mutate(input),
		(result) => [
			dayRecordPathFor(input.journalId, result.date, result.id),
		],
	);
}

export function deleteDayRecord(input: {
	dayRecordId: string;
}): Promise<{ path: string }> {
	return nativeWrite(
		() => client().deleteDayRecord.mutate(input),
		(result) => [result.path],
	);
}

export async function deleteJournal(input: {
	journalId: string;
}): Promise<{ path: string }> {
	// The delete tombstones every file the journal holds, but its result names
	// only the config path. Read the live day record paths first so every local
	// tombstone joins the sync queue and reaches the server too.
	const dayRecordPaths = isNative()
		? await client()
				.listDayRecords.query({ journalId: input.journalId })
				.then((records) =>
					records.map(
						(record) => `${input.journalId}/${record.fileName}`,
					),
				)
				.catch(() => [] as string[])
		: [];
	const result = await nativeWrite(
		() => client().deleteJournal.mutate(input),
		(result) => [result.path],
	);
	if (dayRecordPaths.length > 0) {
		await syncEngine.noteLocalChange(dayRecordPaths);
	}
	noteJournalDeleted(input.journalId);
	return result;
}

// Deletes the journal on the backing store and returns the surviving list, so
// callers never have to re-sync and filter locally afterwards.
export async function removeJournal(
	journal: JournalListItem,
): Promise<JournalListItem[]> {
	await deleteJournal({ journalId: journal.id });
	// The journals entry reopens the last opened journal; drop the pointer here
	// so deleting that journal leaves the list on the grid. The configuration
	// entry point has its own pointer and must forget the same journal.
	await forgetLastJournal(journal.id);
	await forgetLastForm(journal.id);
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
