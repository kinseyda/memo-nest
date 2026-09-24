import { defineStore } from "pinia";
import { ref } from "vue";
import { Network } from "@capacitor/network";

// Reactive connectivity state shared across the app. The banner, the
// repository layer and (later) the sync engine all read from here. The
// @capacitor/network plugin reports real network state on Android/iOS and
// falls back to navigator.onLine on the web.
export const useConnectivityStore = defineStore("connectivity", () => {
	const isOnline = ref(true);
	let started = false;
	const onlineListeners = new Set<() => void>();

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
			onlineListeners.forEach((listener) => listener());
		}
	}

	async function start() {
		if (started) return;
		started = true;
		try {
			const status = await Network.getStatus();
			setOnline(status.connected);
			Network.addListener("networkStatusChange", (status) => {
				setOnline(status.connected);
			});
		} catch {
			// The plugin is unavailable (e.g. a plain web build without the
			// package). Leave the optimistic default in place; requests that
			// fail will flip the flag via markOffline().
		}
	}

	// A failed request is a stronger offline signal than the network flag
	// alone (captive portals, unreachable backend), so repository calls
	// report back here. The next successful request flips us back online.
	function markOffline() {
		setOnline(false);
	}

	function markOnline() {
		setOnline(true);
	}

	return { isOnline, start, onOnline, markOffline, markOnline };
});
