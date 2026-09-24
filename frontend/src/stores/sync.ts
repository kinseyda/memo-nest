import { defineStore } from "pinia";
import { ref } from "vue";

// UI-facing sync state, written by the sync engine and read by the offline
// banner and the header status component.
export const useSyncStore = defineStore("sync", () => {
	const pendingCount = ref(0);
	const syncing = ref(false);
	const lastSyncAt = ref<number | null>(null);
	const lastError = ref<string | null>(null);

	return { pendingCount, syncing, lastSyncAt, lastError };
});
