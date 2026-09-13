import { toast } from "vue-sonner";
import { trpc } from "./trpc";
import { useConnectivityStore } from "@/stores/connectivity";
import { useSyncStore } from "@/stores/sync";
import { isNetworkFailure, errorCode } from "./errors";
import { applyFormEntry, emptyDayRecord } from "./dayRecordOps";
import * as db from "./db";
import type {
	DayRecord,
	JournalConfiguration,
} from "../../../shared/types";
import type { OutboxOp, NewOutboxOp } from "./db";

const FLUSH_DEBOUNCE_MS = 500;

// Replays queued offline mutations and then refreshes the local cache from the
// server. Single-flight for flush and pull; triggered on reconnect, app startup
// and manual retry. The outbox entry itself is the durable source of truth for
// an offline edit, so a crash between enqueue and sync cannot lose it.
class SyncEngine {
	private flushRunning = false;
	private pullRunning = false;
	private debounceTimer: ReturnType<typeof setTimeout> | undefined;
	private hadPermanentIssue = false;
	private wired = false;
	private lastFailureSignature = "";

	// The online-listener subscription needs an active Pinia store, which only
	// exists after the app mounts. Wire it lazily on the first sync call.
	private wire(): void {
		if (this.wired) return;
		this.wired = true;
		const connectivity = useConnectivityStore();
		connectivity.onOnline(() => this.scheduleFlush());
	}

	async enqueue(op: NewOutboxOp): Promise<void> {
		this.wire();
		const fullOp = {
			...op,
			id: crypto.randomUUID(),
			createdAt: Date.now(),
			attempts: 0,
		} as OutboxOp;
		await db.enqueueOutbox(fullOp);
		await this.refreshPending();
		this.scheduleFlush();
	}

	scheduleFlush() {
		clearTimeout(this.debounceTimer);
		this.debounceTimer = setTimeout(() => {
			void this.syncNow();
		}, FLUSH_DEBOUNCE_MS);
	}

	// Public entry point for the retry button and startup. Runs push-then-pull
	// in a single logical sync so the pull never sees a half-pushed state.
	async syncNow(): Promise<void> {
		this.wire();
		const syncStore = useSyncStore();
		syncStore.syncing = true;
		try {
			await this.flush();
			const remaining = await db.listOutbox();
			if (remaining.length === 0) {
				await this.pull();
			}
		} finally {
			useSyncStore().syncing = false;
		}
	}

	private async refreshPending(): Promise<void> {
		const ops = await db.listOutbox();
		useSyncStore().pendingCount = ops.length;
	}

	private async flush(): Promise<void> {
		const connectivity = useConnectivityStore();
		if (this.flushRunning || !connectivity.isOnline) return;
		this.flushRunning = true;
		try {
			const ops = await db.listOutbox();
			for (const op of ops) {
				if (!connectivity.isOnline) break;
				try {
					await this.pushOp(op);
					await db.removeOutbox(op.id);
				} catch (error) {
					if (isNetworkFailure(error)) {
						connectivity.markOffline();
						await db.bumpOutboxAttempts(op.id);
						break;
					}
					if (this.isBenignDeleteError(op, errorCode(error))) {
						await db.removeOutbox(op.id);
						continue;
					}
					// Permanent server rejection (conflict, gone journal, …):
					// drop the op so it never loops, and tell the user. The
					// same failure repeating across reconnects toasts only once
					// so a stuck queue doesn't spam them.
					const signature = this.failureSignature(op, error);
					if (signature !== this.lastFailureSignature) {
						this.lastFailureSignature = signature;
						toast.error(this.describeFailure(op, error));
					}
					this.hadPermanentIssue = true;
					useSyncStore().lastError = `Sync failed: ${
						error instanceof Error ? error.message : String(error)
					}`;
					await db.removeOutbox(op.id);
				}
			}
		} finally {
			this.flushRunning = false;
			await this.refreshPending();
		}
	}

	private isBenignDeleteError(
		op: OutboxOp,
		code: string | undefined,
	): boolean {
		if (op.type !== "deleteDayRecord" && op.type !== "deleteJournal") {
			return false;
		}
		// Deleting something the server no longer has is already a success.
		return code === "NOT_FOUND";
	}

	private opLabel(op: OutboxOp): string {
		if (op.type === "deleteJournal") return ` for journal ${op.payload.journalId}`;
		if (op.type === "deleteDayRecord") return ` for entry ${op.payload.dayRecordId}`;
		return "";
	}

	// Identifies a failure across retries so the same toast doesn't repeat on
	// every reconnect while a queue item is stuck.
	private failureSignature(op: OutboxOp, error: unknown): string {
		return `${op.type}/${op.id}/${errorCode(error) ?? "UNKNOWN"}`;
	}

	// Permanent-failure message with guidance for the two cases the user can
	// fix (a conflicting journal name; an item that vanished server-side).
	private describeFailure(op: OutboxOp, error: unknown): string {
		const code = errorCode(error);
		const raw = error instanceof Error ? error.message : String(error);
		if (code === "CONFLICT") {
			return `This change conflicts with the server${this.opLabel(op)}. ${raw}. Rename the journal and save again.`;
		}
		if (code === "NOT_FOUND") {
			return `This${this.opLabel(op) || " change"} no longer exists on the server, so it was skipped.`;
		}
		return `Sync failed${this.opLabel(op)}: ${raw}`;
	}

	private async pushOp(op: OutboxOp): Promise<void> {
		switch (op.type) {
			case "storeFormEntry":
				return this.pushStoreFormEntry(op);
			case "storeDayRecord": {
				await trpc.storeDayRecord.mutate({
					journalId: op.payload.journalId,
					dayRecord: op.payload.dayRecord,
				});
				await db.putDayRecord({
					journalId: op.payload.journalId,
					date: op.payload.dayRecord.date,
					record: op.payload.dayRecord,
					syncedAt: Date.now(),
				});
				return;
			}
			case "storeJournalConfig": {
				await trpc.storeJournalConfig.mutate({
					journalId: op.payload.journalId,
					config: op.payload.config,
				});
				await db.putJournal(op.payload.config, Date.now());
				return;
			}
			case "deleteDayRecord": {
				await trpc.deleteDayRecord.mutate({
					dayRecordId: op.payload.dayRecordId,
				});
				const hit = await db.getDayRecordById(op.payload.dayRecordId);
				if (hit) await db.deleteDayRecord(hit.journalId, hit.date);
				return;
			}
			case "deleteJournal": {
				await trpc.deleteJournal.mutate({
					journalId: op.payload.journalId,
				});
				await db.deleteJournal(op.payload.journalId);
				await db.deleteDayRecordsForJournal(op.payload.journalId);
				return;
			}
		}
	}

	// storeFormEntry is replayed as fetch-merge-push so it is idempotent: the
	// current server record is fetched, the single entry is merged in (daily
	// replace, quick append), and the whole day record is pushed. Re-applying a
	// retried op is a no-op thanks to entry-id dedupe, so a lost response can
	// never create a duplicate quick entry.
	private async pushStoreFormEntry(op: Extract<OutboxOp, { type: "storeFormEntry" }>): Promise<void> {
		const { journalId, date, entryType, formEntry } = op.payload;
		let serverRecord: DayRecord;
		try {
			serverRecord = await trpc.getDayRecord.query({ journalId, date });
		} catch (error) {
			if (errorCode(error) === "NOT_FOUND") {
				serverRecord = emptyDayRecord(date);
			} else {
				throw error;
			}
		}
		const merged = applyFormEntry(serverRecord, formEntry, entryType);
		if (merged !== serverRecord) {
			await trpc.storeDayRecord.mutate({ journalId, dayRecord: merged });
		}
		await db.putDayRecord({
			journalId,
			date,
			record: merged,
			syncedAt: Date.now(),
		});
	}

	// Refreshes the local cache from the server. Push-then-pull ordering means
	// the server already reflects our offline edits when this runs, so we never
	// overwrite our own work with a stale copy.
	private async pull(): Promise<void> {
		const connectivity = useConnectivityStore();
		if (this.pullRunning || !connectivity.isOnline) return;
		this.pullRunning = true;
		try {
			const remoteJournals = await trpc.listJournals.query();
			const cachedJournals = await db.getJournals();
			const remoteIds = new Set(remoteJournals.map((j) => j.id));

			// Journals that disappeared server-side (deleted on another
			// device) are dropped locally — unless a queued/conflicted op is
			// the reason they are missing, in which case we keep the data.
			const outbox = await db.listOutbox();
			const keepLocalOnly = outbox.length > 0 || this.hadPermanentIssue;
			if (!keepLocalOnly) {
				for (const cached of cachedJournals) {
					if (!remoteIds.has(cached.id)) {
						await db.deleteJournal(cached.id);
						await db.deleteDayRecordsForJournal(cached.id);
					}
				}
			}

			for (const journal of remoteJournals) {
				await this.pullJournal(journal);
			}

			useSyncStore().lastSyncAt = Date.now();
			useSyncStore().lastError = null;
			this.hadPermanentIssue = false;
			await db.setAccountRecord("sync", { lastSyncAt: Date.now() });
		} finally {
			this.pullRunning = false;
		}
	}

	private async pullJournal(journal: JournalConfiguration): Promise<void> {
		await db.putJournal(journal, Date.now());
		const remotePayloads = await trpc.listDayRecords.query({
			journalId: journal.id,
		});
		const remoteByDate = new Map(
			remotePayloads.map((p) => [p.fileName.replace(/\.json$/, ""), p]),
		);
		const localByDate = new Map(
			(await db.listDayRecords(journal.id)).map((r) => [r.date, r]),
		);

		// Fetch records that are new or changed; skip the ones whose id
		// already matches our cache (they cannot have been edited remotely).
		for (const [date, payload] of remoteByDate) {
			const local = localByDate.get(date);
			if (local && local.record.id === payload.id) continue;
			try {
				const record = await trpc.getDayRecord.query({
					journalId: journal.id,
					date,
				});
				await db.putDayRecord({
					journalId: journal.id,
					date,
					record,
					syncedAt: Date.now(),
				});
			} catch {
				// A record that vanished between list and fetch is just gone.
			}
		}

		// Records we still hold for dates the server no longer lists were
		// deleted remotely (with an empty outbox, there is nothing left to
		// push for them).
		for (const date of localByDate.keys()) {
			if (!remoteByDate.has(date)) {
				await db.deleteDayRecord(journal.id, date);
			}
		}
	}
}

export const syncEngine = new SyncEngine();