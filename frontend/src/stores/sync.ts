import { defineStore } from "pinia";
import { ref } from "vue";

// UI-facing sync state, written by the sync engine and read by the header
// status component.
export const useSyncStore = defineStore("sync", () => {
	const pendingCount = ref(0);
	const syncing = ref(false);
	const lastSyncAt = ref<number | null>(null);
	const lastError = ref<string | null>(null);
	// A server account's journal is open on this device but no session exists to
	// sync it with, because the app was signed out and then unlocked with the
	// device lock. Writes keep queueing locally; the header status offers the
	// password that resumes syncing. Distinct from lastError because retrying
	// cannot fix it and nothing is wrong with the data.
	const awaitingAuth = ref(false);

	return { pendingCount, syncing, lastSyncAt, lastError, awaitingAuth };
});
