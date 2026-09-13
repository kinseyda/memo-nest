import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { getOfflineAccount, promptDeviceAuth, type UnlockResult } from "@/lib/offlineAuth";
import type { OfflineAccount } from "@/lib/db";

// Offline-session state machine from the design doc:
// anonymous → signedIn(online) → offlineLocked → offlineUnlocked.
export const useSessionStore = defineStore("session", () => {
	const state = ref<"anonymous" | "signedIn" | "offlineLocked" | "offlineUnlocked">(
		"anonymous",
	);
	const offlineAccount = ref<OfflineAccount | null>(null);

	const isOfflineUnlocked = computed(() => state.value === "offlineUnlocked");
	const hasOfflineAccount = computed(() => offlineAccount.value !== null);

	// Called once from main.ts before the router performs its first navigation,
	// so the route guard can decide where a cold start lands.
	async function restore(): Promise<void> {
		const account = await getOfflineAccount();
		offlineAccount.value = account ?? null;
		state.value = account ? "offlineLocked" : "anonymous";
	}

	function noteSignedIn(): void {
		state.value = "signedIn";
	}

	// A session that died while offline must not strand the user: the offline
	// account stays so the login screen can offer a device unlock.
	function lockOffline(): void {
		if (offlineAccount.value) state.value = "offlineLocked";
		else state.value = "anonymous";
	}

	async function unlockOffline(): Promise<UnlockResult> {
		if (state.value === "offlineUnlocked") return { ok: true };
		const result = await promptDeviceAuth();
		if (result.ok) state.value = "offlineUnlocked";
		return result;
	}

	// Explicit sign-out (and nothing else) wipes the offline account, which is
	// intentionally kept on mere session expiry so offline access survives.
	function clearAccount(): void {
		offlineAccount.value = null;
		state.value = "anonymous";
	}

	return {
		state,
		offlineAccount,
		isOfflineUnlocked,
		hasOfflineAccount,
		restore,
		noteSignedIn,
		lockOffline,
		unlockOffline,
		clearAccount,
	};
});