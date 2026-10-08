import { defineStore } from "pinia";
import { ref } from "vue";
import { Network } from "@capacitor/network";
import { getBackendUrl } from "@/lib/auth";

// Reachability probing is separate from the OS network status: a device can
// report "connected" (Wi-Fi associated, no route to the backend) for a long
// time, and the backend can come back while that status never changes. A short
// idle probe classifies the link and a low-frequency retry recovers it.

const PROBE_TIMEOUT_MS = 4_000;
const OFFLINE_RETRY_MS = 30_000;

// Reactive connectivity state shared across the app. The banner, the
// repository layer and the sync engine all read from here. The
// @capacitor/network plugin reports real network state on Android/iOS and
// falls back to navigator.onLine on the web.
export const useConnectivityStore = defineStore("connectivity", () => {
	const isOnline = ref(true);
	// False until the first classification lands. isOnline starts optimistic so
	// callers that await `ready` get the verdict instead of the guess, but a UI
	// that reports "the server answered" has to be able to tell the guess from a
	// real result.
	const settled = ref(false);

	let started = false;
	let activeProbe: Promise<void> | null = null;
	let settleReady: (() => void) | undefined;
	let offlineRetry: ReturnType<typeof setTimeout> | undefined;
	const onlineListeners = new Set<() => void>();

	// Resolves once the first reachability probe has settled, so callers can
	// distinguish "definitely offline" from "still classifying the link". A
	// navigation or sync that awaits this before touching the network gets the
	// offline verdict up front instead of paying a full request timeout.
	const ready: Promise<void> = new Promise((resolve) => {
		settleReady = resolve;
	});

	// The sync engine subscribes here so it can flush the outbox the moment a
	// connection comes back. A simple callback set avoids coupling the store to
	// the engine and works for both the plugin listener and explicit marks.
	function onOnline(listener: () => void): () => void {
		onlineListeners.add(listener);
		return () => onlineListeners.delete(listener);
	}

	function setOnline(value: boolean) {
		if (isOnline.value === value) return;
		isOnline.value = value;
		if (value) {
			if (offlineRetry) {
				clearTimeout(offlineRetry);
				offlineRetry = undefined;
			}
			onlineListeners.forEach((listener) => listener());
		} else {
			scheduleOfflineRetry();
		}
	}

	// /health answers without authentication on every reachable backend; any
	// HTTP response (even a 404 from a proxy) proves reachability, so only a
	// transport error or our own abort classifies the link as offline.
	async function runProbe(): Promise<void> {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
		try {
			await fetch(`${getBackendUrl()}/health`, {
				signal: controller.signal,
				cache: "no-store",
			});
			setOnline(true);
		} catch {
			setOnline(false);
		} finally {
			clearTimeout(timer);
			settled.value = true;
			settleReady?.();
			settleReady = undefined;
			// Keep probing every OFFLINE_RETRY_MS while offline so a backend
			// that returns (with no OS network change) is eventually detected;
			// a successful probe cancels this via setOnline(true).
			if (!isOnline.value) scheduleOfflineRetry();
		}
	}

	// Collapses concurrent callers onto one request. An explicit retry has to
	// await the outcome, so it cannot be told to go away when a probe is already
	// running the way a fire-and-forget caller can.
	function probe(): Promise<void> {
		activeProbe ??= runProbe().finally(() => {
			activeProbe = null;
		});
		return activeProbe;
	}

	function scheduleOfflineRetry() {
		if (offlineRetry) return;
		offlineRetry = setTimeout(() => {
			offlineRetry = undefined;
			void probe();
		}, OFFLINE_RETRY_MS);
	}

	async function start() {
		if (started) return;
		started = true;
		try {
			const status = await Network.getStatus();
			setOnline(status.connected);
			Network.addListener("networkStatusChange", (status) => {
				setOnline(status.connected);
				// OS re-connect is not proof of reachability; re-probe so a
				// blackholed link does not sit "online" until a request fails.
				if (status.connected) void probe();
			});
			if (status.connected) {
				void probe();
			} else {
				// No link yet; nothing to probe. Settle immediately so offline
				// navigation is instant instead of waiting out a probe.
				settled.value = true;
				settleReady?.();
				settleReady = undefined;
			}
		} catch {
			// The plugin is unavailable (e.g. a plain web build without the
			// package). Leave the optimistic default in place; requests that
			// fail will flip the flag via markOffline().
			settled.value = true;
			settleReady?.();
			settleReady = undefined;
		}
	}

	// A failed request is a stronger offline signal than the network flag
	// alone (captive portals, unreachable backend), so repository calls
	// report back here. Both marks settle the state: a real request either
	// way is a better classification than the optimistic default. The next
	// successful request flips us back online.
	function markOffline() {
		settled.value = true;
		setOnline(false);
	}

	function markOnline() {
		settled.value = true;
		setOnline(true);
	}

	// An explicit "try again" from the user. The stored verdict goes stale on
	// its own: the idle retry runs every OFFLINE_RETRY_MS, but a backend that
	// just came back would otherwise wait for that, and a manual retry has no
	// reason to. Resolves to whether the link is up.
	async function reprobe(): Promise<boolean> {
		if (isOnline.value) return true;
		if (offlineRetry) {
			clearTimeout(offlineRetry);
			offlineRetry = undefined;
		}
		await probe();
		return isOnline.value;
	}

	return {
		isOnline,
		settled,
		ready,
		start,
		onOnline,
		markOffline,
		markOnline,
		reprobe,
	};
});
