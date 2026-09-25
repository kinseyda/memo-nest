import { defineStore } from "pinia";
import { ref } from "vue";

const STORAGE_KEY = "memonest.debug-mode";

// Developer-only diagnostics flag. Consumers (e.g. the repository or sync
// layers) opt in to extra logging by reading `enabled`. It is a device
// preference like the theme, so it lives in localStorage and never syncs.
export const useDebugModeStore = defineStore("debugMode", () => {
	const enabled = ref(false);

	// Reads the persisted choice once (synchronously) so a cold boot starts
	// with the same debug state the user left behind.
	function load(): void {
		try {
			enabled.value = localStorage.getItem(STORAGE_KEY) === "1";
		} catch {
			// Storage unavailable (private mode / webview) — keep the default.
		}
	}

	function set(value: boolean): void {
		enabled.value = value;
		try {
			localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
		} catch {
			// Storage unavailable — the state still applies for this session.
		}
	}

	return { enabled, load, set };
});