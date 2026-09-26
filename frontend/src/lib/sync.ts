import { App } from "@capacitor/app";
import { getTrpc } from "./trpc";
import { deviceStore } from "./capacitorStore";
import { getLocalApi, getLocalUserId, isNative } from "./localApi";
import { getOfflineAccount } from "./offlineAuth";
import { getPref, setPref } from "./preferences";
import { useConnectivityStore } from "@/stores/connectivity";
import { useSyncStore } from "@/stores/sync";
import { errorMessage, isNetworkFailure } from "./errors";

const SYNC_DEBOUNCE_MS = 500;
const POLL_INTERVAL_MS = 60_000;
const LAST_SYNC_KEY = "lastSyncAt";

// Whole-file envelope sync. On native devices the journal lives in the local
// JSON-file store and this engine converges it with the server: pull applies
// whatever the server has that is newer, then push every local envelope and let
// the server last-write-wins its way through our changes (it rejects anything
// stale, so pushing our full set is always safe). Tombstones that the server
// confirms as deleted are physically removed from the device so they don't
// accumulate. The web build is a thin client and participates in no sync.
class SyncEngine {
	private syncRunning = false;
	private debounceTimer: ReturnType<typeof setTimeout> | undefined;
	private pollTimer: ReturnType<typeof setInterval> | undefined;
	private wired = false;
	private pending = 0;
	private appActive = true;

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
		// envelopes) and syncRunning de-duplicates any overlapping run.
		this.pollTimer = setInterval(() => {
			if (this.appActive) void this.syncNow();
		}, POLL_INTERVAL_MS);
	}

	// A local write just happened; it is "pending" until the next successful
	// sync acknowledges it. Drives the pending-count UI on the offline banner.
	// A device-local account has no server to acknowledge anything, so its
	// writes are never counted as pending.
	async noteLocalChange(): Promise<void> {
		const account = await getOfflineAccount();
		if (account?.kind === "local") return;
		this.pending += 1;
		useSyncStore().pendingCount = this.pending;
		this.scheduleFlush();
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
	}

	async syncNow(): Promise<void> {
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
		if (!connectivity.isOnline || this.syncRunning) return;
		let local;
		let userId;
		try {
			local = getLocalApi();
			userId = getLocalUserId();
		} catch {
			// No local user (e.g. signed out); nothing to sync.
			return;
		}
		this.syncRunning = true;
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
			}

			// 2. Push: send every local envelope to the server. The server
			//    applies only what is newer (config-first), so re-sending the
			//    full set can neither resurrect stale data nor overwrite a
			//    newer remote edit. Reporting current state per path doubles as
			//    the confirmation needed to retire tombstones below.
			const merged = await local.sync.manifest();
			const pushItems: {
				path: string;
				updatedAt: number;
				deleted?: boolean;
				data?: unknown;
			}[] = [];
			for (const path of Object.keys(merged)) {
				const envelope = await deviceStore.get(userId, path);
				if (!envelope) continue; // vanished mid-scan; nothing to push
				pushItems.push({
					path,
					updatedAt: merged[path].updatedAt,
					deleted: merged[path].deleted,
					data: envelope.data,
				});
			}
			const pushed =
				pushItems.length > 0
					? await getTrpc().sync.push.mutate({ items: pushItems })
					: { results: [] };

			// 3. Tombstone cleanup: once the server confirms a path is deleted,
			//    the local file can go too (the server retains the tombstone,
			//    so other devices still learn about the delete). Double-check
			//    the local envelope is really a tombstone first so a server
			//    look-and-local-live revision tie can never delete live data.
			for (const result of pushed.results) {
				if (result.currentDeleted !== true) continue;
				const localEnvelope = await deviceStore.get(userId, result.path);
				if (localEnvelope?.deleted === true) {
					await deviceStore.deletePhysical(userId, result.path);
				}
			}

			const lastSyncAt = Date.now();
			await setPref(LAST_SYNC_KEY, lastSyncAt);
			syncStore.lastSyncAt = lastSyncAt;
			syncStore.lastError = null;
			this.pending = 0;
			syncStore.pendingCount = 0;
		} catch (error) {
			if (isNetworkFailure(error)) {
				connectivity.markOffline();
			} else {
				// Surprising non-network failure: surface it, keep pending.
				syncStore.lastError = errorMessage(error);
			}
		} finally {
			syncStore.syncing = false;
			this.syncRunning = false;
		}
	}
}

export const syncEngine = new SyncEngine();
