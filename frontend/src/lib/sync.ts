import { App } from "@capacitor/app";
import { getTrpc } from "./trpc";
import { deviceStore, hasDeviceData } from "./capacitorStore";
import { ensureLocalApi, getLocalUserId } from "./localApi";
import { isNative } from "./platform";
import { doesSessionExistBounded } from "./auth";
import { getOfflineAccount } from "./offlineAuth";
import { getPref, setPref } from "./preferences";
import { useConnectivityStore } from "@/stores/connectivity";
import { useSyncStore } from "@/stores/sync";
import { errorMessage, isNetworkFailure } from "./errors";
import { configFileName } from "@shared/paths";
import type { SyncEnvelope } from "@shared/schemas";

const SYNC_DEBOUNCE_MS = 500;
const POLL_INTERVAL_MS = 60_000;
const LAST_SYNC_KEY = "lastSyncAt";
const DIRTY_PATHS_KEY = "dirtySyncPaths";
// How recently a sync must have completed for a read to skip converging. The
// engine already re-pulls on a poll, on app-foreground and after each local
// write, so a read arriving moments after a successful sync has nothing new to
// fetch — and paying a full manifest scan plus a round-trip for it is what made
// opening a page feel slow on a device.
const MIN_CONVERGE_INTERVAL_MS = 15_000;
// Paths are pushed in batches because the server's push input is capped.
const MAX_PUSH_BATCH = 200;
// The proxy and the JSON body parser cap a request at 2 MB, so a batch also
// stops below that: a journal adopted from a local account arrives as one
// backlog, and a batch of large day records can overshoot the cap long before
// it reaches MAX_PUSH_BATCH items.
const MAX_PUSH_BYTES = 1_500_000;

function jsonByteLength(value: unknown): number {
	return new TextEncoder().encode(JSON.stringify(value)).length;
}

// Whole-file envelope sync. On native devices the journal lives in the local
// JSON-file store and this engine converges it with the server: pull applies
// whatever the server has that is newer, then push the local writes the server
// has not confirmed yet and let it last-write-wins them through. Because the
// server keeps whichever revision is higher, re-sending an unchanged envelope
// can never win, so only paths in the dirty set are pushed. Tombstones that the
// server confirms as deleted are physically removed from the device so they
// don't accumulate. The web build is a thin client and participates in no sync.
class SyncEngine {
	private inFlight: Promise<void> | null = null;
	private debounceTimer: ReturnType<typeof setTimeout> | undefined;
	private pollTimer: ReturnType<typeof setInterval> | undefined;
	private wired = false;
	private pending = 0;
	private appActive = true;
	// Local paths the server has not confirmed at their current revision.
	// Persisted alongside the store because an in-memory set would strand a
	// write made moments before the app was killed.
	private dirty = new Set<string>();
	private dirtyLoaded = false;
	private lastSyncedAt = 0;

	// Attaches the lifecycle listeners that keep the device converging with the
	// server even when nothing is being edited locally. Called from syncNow and
	// eagerly from App.bootstrap so the foreground/online/poll triggers are live
	// before the first real sync (a fresh login page never calls syncNow).
	wire(): void {
		if (this.wired) return;
		this.wired = true;
		if (!isNative()) return;
		const connectivity = useConnectivityStore();
		connectivity.onOnline(() => this.scheduleFlush());
		// Re-sync when the app returns to the foreground so edits made on
		// another device appear without a manual retry.
		void App.addListener("appStateChange", ({ isActive }) => {
			this.appActive = isActive;
			if (isActive) this.scheduleFlush();
		});
		// Low-frequency poll so changes made elsewhere surface within a minute
		// even while the app sits open and foregrounded. Sync is cheap (LWW
		// envelopes) and overlapping runs collapse onto the one in flight.
		this.pollTimer = setInterval(() => {
			if (this.appActive) void this.syncNow();
		}, POLL_INTERVAL_MS);
	}

	// A local write just happened. It is "pending" — surfaced by the offline
	// banner until a push confirms it — and its paths join the dirty set, which
	// is what the next push actually sends. A device-local account has no server
	// to acknowledge anything, so its writes are never tracked.
	async noteLocalChange(paths: readonly string[]): Promise<void> {
		const account = await getOfflineAccount();
		if (account?.kind === "local") return;
		await this.loadDirty();
		for (const path of paths) this.dirty.add(path);
		// Derived from the set rather than incremented, so re-saving the same
		// record (the common case while editing) does not inflate the count the
		// offline banner shows.
		this.pending = this.dirty.size;
		useSyncStore().pendingCount = this.pending;
		await this.saveDirty();
		this.scheduleFlush();
	}

	// Reads the persisted dirty set once. A local write can land before the
	// offline account has been restored, so this is re-checked on every write
	// rather than only at startup.
	private async loadDirty(): Promise<void> {
		if (this.dirtyLoaded) return;
		this.dirtyLoaded = true;
		try {
			const stored = await getPref<string[]>(DIRTY_PATHS_KEY, []);
			if (Array.isArray(stored)) {
				for (const path of stored) this.dirty.add(path);
			}
		} catch {
			// Unreadable preferences just mean an empty set; the local store
			// still holds the data, it just converges on the next full pull.
		}
	}

	private async saveDirty(): Promise<void> {
		try {
			await setPref(DIRTY_PATHS_KEY, [...this.dirty]);
		} catch {
			// Losing the mirror costs a redundant push, never data: the local
			// store is the durable copy and a later pull re-converges it.
		}
	}

	scheduleFlush(): void {
		clearTimeout(this.debounceTimer);
		this.debounceTimer = setTimeout(() => {
			void this.syncNow();
		}, SYNC_DEBOUNCE_MS);
	}

	// Seeds the persisted last-sync label so the header shows a stale-but-real
	// "Synced HH:MM" right after launch instead of nothing.
	async restore(): Promise<void> {
		const lastSyncAt = await getPref<number | null>(LAST_SYNC_KEY, null);
		useSyncStore().lastSyncAt = lastSyncAt;
		this.lastSyncedAt = lastSyncAt ?? 0;
		await this.loadDirty();
		// A write confirmed before the app was killed has no push left to make,
		// so it should not keep showing as pending.
		this.pending = this.dirty.size;
		useSyncStore().pendingCount = this.pending;
		// Whether a server account still holds a session is deliberately left
		// undecided here. The reachability probe has not landed yet, so isOnline
		// is still its optimistic default and doesSessionExist() would go out
		// against a link nobody has confirmed, with no timeout of its own —
		// holding a boot on an unreachable backend for the platform's full
		// connect timeout. runSync() asks the same question once the probe has
		// settled, which bounds the wait and keeps an unreachable server from
		// being read as a missing password.
	}

	// Concurrent callers share a single run. A page that issues several reads at
	// once (the journal list fans out three) must still converge with the server
	// before any of them touches the local store, and must not pay for parallel
	// pulls over the same paths.
	syncNow(): Promise<void> {
		if (this.inFlight) return this.inFlight;
		this.inFlight = this.runSync().finally(() => {
			this.inFlight = null;
		});
		return this.inFlight;
	}

	// Convergence for a read: full when there is unconfirmed local state to push
	// or the last sync is stale, skipped when a sync just completed. Skipping
	// still awaits a run in progress so a read never overtakes one.
	async syncIfStale(): Promise<void> {
		if (this.dirty.size > 0) {
			await this.syncNow();
			return;
		}
		if (Date.now() - this.lastSyncedAt < MIN_CONVERGE_INTERVAL_MS) {
			await (this.inFlight ?? Promise.resolve());
			return;
		}
		await this.syncNow();
	}

	// Whether the device store holds a snapshot for the current account, so a
	// read can be served from it without a network wait. Throws (locked store,
	// no account) resolve as "no snapshot" and fall through to syncIfStale.
	private async storeHasData(): Promise<boolean> {
		let userId: string;
		try {
			userId = getLocalUserId();
		} catch {
			return false;
		}
		try {
			return await hasDeviceData(userId);
		} catch {
			return false;
		}
	}

	// Called before every repository read. A device that already holds the
	// account's snapshot serves the read from it immediately — cached data is
	// never hostage to the network — while convergence continues in the
	// background. Only a device with nothing cached waits on a sync, because
	// the server is the only other source. The web build has no local store and
	// returns at once; device-local accounts have no server to converge with.
	async prepareRead(): Promise<void> {
		if (!isNative()) return;
		const account = await getOfflineAccount();
		if (account?.kind === "local") return;
		if (await this.storeHasData()) {
			const connectivity = useConnectivityStore();
			// A settled offline link has nothing to converge with; skipping the
			// flush spares a no-op run. An unsettled or online link pushes
			// convergence into the debounced background sync.
			if (connectivity.settled && !connectivity.isOnline) return;
			this.scheduleFlush();
			return;
		}
		await this.syncIfStale();
	}

	// An explicit retry from the user. The offline short-circuit in runSync
	// exists to keep background runs from stalling on an unreachable backend, but
	// a retry asked for in the UI has to find out for itself: the stored verdict
	// is a cached probe that can be tens of seconds stale, so re-probe rather
	// than trust it. Once the link answers, runSync's own guards apply as usual.
	async retryNow(): Promise<void> {
		const connectivity = useConnectivityStore();
		if (connectivity.isOnline || (await connectivity.reprobe())) {
			await this.syncNow();
		}
	}

	private async runSync(): Promise<void> {
		this.wire();
		const syncStore = useSyncStore();
		if (!isNative()) return;
		// A device-local account has no server to converge with until it is
		// attached to one; syncing would only trip over the missing session.
		const account = await getOfflineAccount();
		if (account?.kind === "local") return;
		const connectivity = useConnectivityStore();
		// Classify the link first: a boot on a blackholed backend reports
		// "online" until the reachability probe settles, and a pull against it
		// would stall this read on the full request timeout. Awaiting the probe
		// (a no-op once settled) turns that into one quick bounded wait.
		await connectivity.ready;
		if (!connectivity.isOnline) return;
		// A server account unlocked with the device lock has no session, and a
		// sync request without one is rejected rather than queued. Checked up
		// front because the alternative is worse than a wasted request: the
		// poll timer retried forever, reporting a failure no retry could fix,
		// and the rejection could trip the session-expired hook and eject the
		// user from the journal they had just unlocked. Writes made here stay
		// queued, and the header status asks for the password that resumes this.
		if (!(await doesSessionExistBounded())) {
			syncStore.awaitingAuth = true;
			// Anything left over from before the session went away is stale now
			// and would keep reading as a failure the user cannot act on.
			syncStore.lastError = null;
			return;
		}
		syncStore.awaitingAuth = false;
		let local;
		let userId;
		try {
			local = await ensureLocalApi();
			userId = getLocalUserId();
		} catch {
			// No local user (e.g. signed out); nothing to sync.
			return;
		}
		syncStore.syncing = true;
		try {
			// 1. Pull: apply whatever the server has that this device lacks or
			//    has at an older revision. Serving tombstones to a path the
			//    device never had is skipped server-side, so nothing phantom
			//    appears here either.
			const localManifest = await local.sync.manifest();
			const pulled = await getTrpc().sync.pull.query({
				remoteManifest: localManifest,
			});
			if (pulled.items.length > 0) {
				await local.sync.push({ items: pulled.items });
				// A pulled tombstone is only retired once the server confirms
				// the delete, and that confirmation arrives on a push. Queue it
				// so the next push acknowledges it and the file can be dropped.
				for (const item of pulled.items) {
					if (item.deleted === true) this.dirty.add(item.path);
				}
			}

			// 2. Push: send the local writes the server has not confirmed. The
			//    server keeps whichever revision is higher, so an envelope it
			//    already holds can never win and re-sending it is pure
			//    bandwidth — the dirty set is what makes this proportional to
			//    the edits rather than to the whole journal. Reporting current
			//    state per path doubles as the confirmation needed to retire
			//    tombstones below.
			//
			//    Configs go first so every journal exists on the server before its
			//    day records reach it, even when the backlog spans several batches.
			const paths = [...this.dirty].sort((a, b) => {
				const aConfig = a.endsWith(`/${configFileName}`) ? 0 : 1;
				const bConfig = b.endsWith(`/${configFileName}`) ? 0 : 1;
				return aConfig - bConfig;
			});
			let batch: SyncEnvelope[] = [];
			let batchBytes = 0;
			const pushBatch = async (): Promise<void> => {
				if (batch.length === 0) return;
				const items = batch;
				batch = [];
				batchBytes = 0;
				const pushed = await getTrpc().sync.push.mutate({ items });

				// 3. Tombstone cleanup: once the server confirms a path is
				//    deleted, the local file can go too (the server retains the
				//    tombstone, so other devices still learn about the delete).
				//    Double-check the local envelope is really a tombstone first
				//    so a server look-and-local-live revision tie can never
				//    delete live data.
				for (const result of pushed.results) {
					// Every result means the server has now seen this path at its
					// current revision, whether it applied it or rejected it as
					// stale, so in both cases it leaves the dirty set. A path
					// written while this run was in flight was not in the
					// snapshot and is therefore still queued.
					this.dirty.delete(result.path);
					if (result.currentDeleted !== true) continue;
					const localEnvelope = await deviceStore.get(userId, result.path);
					if (localEnvelope?.deleted === true) {
						await deviceStore.deletePhysical(userId, result.path);
					}
				}
			};
			for (const path of paths) {
				const envelope = await deviceStore.get(userId, path);
				// Physically retired or vanished between the write and now:
				// there is nothing left to push, so stop tracking the path.
				if (!envelope) {
					this.dirty.delete(path);
					continue;
				}
				const item: SyncEnvelope = {
					path,
					updatedAt: envelope.updatedAt,
					deleted: envelope.deleted,
					data: envelope.data,
				};
				const itemBytes = jsonByteLength(item) + 1;
				if (
					batch.length > 0 &&
					(batch.length >= MAX_PUSH_BATCH ||
						batchBytes + itemBytes > MAX_PUSH_BYTES)
				) {
					await pushBatch();
				}
				batch.push(item);
				batchBytes += itemBytes;
			}
			await pushBatch();
			await this.saveDirty();

			const lastSyncAt = Date.now();
			this.lastSyncedAt = lastSyncAt;
			await setPref(LAST_SYNC_KEY, lastSyncAt);
			syncStore.lastSyncAt = lastSyncAt;
			syncStore.lastError = null;
			// Only writes the server confirmed leave the counter; anything still
			// queued stays visible as pending.
			this.pending = this.dirty.size;
			syncStore.pendingCount = this.pending;
		} catch (error) {
			if (isNetworkFailure(error)) {
				connectivity.markOffline();
			} else {
				// Surprising non-network failure: surface it, keep pending.
				syncStore.lastError = errorMessage(error);
			}
		} finally {
			syncStore.syncing = false;
		}
	}
}

export const syncEngine = new SyncEngine();
