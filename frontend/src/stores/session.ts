import { defineStore } from "pinia";
import { computed, ref } from "vue";
import {
	getOfflineAccount,
	promptDeviceAuth,
	type OfflineAccount,
	type UnlockResult,
} from "@/lib/offlineAuth";
import { setLocalUser } from "@/lib/localApi";

export const useSessionStore = defineStore("session", () => {
	const state = ref<
		"anonymous" | "signedIn" | "offlineLocked" | "offlineUnlocked"
	>("anonymous");
	const offlineAccount = ref<OfflineAccount | null>(null);

	const isOfflineUnlocked = computed(() => state.value === "offlineUnlocked");
	const hasOfflineAccount = computed(() => offlineAccount.value !== null);

	// Called once from main.ts before the router performs its first navigation,
	// so the route guard can decide where a cold start lands. The local caller
	// is pointed at the offline account here too, so an offline-native boot can
	// read the journal store the moment the app unlocks.
	async function restore(): Promise<void> {
		const account = await getOfflineAccount();
		offlineAccount.value = account ?? null;
		if (account) {
			setLocalUser({
				sub: account.userId,
				username: account.username ?? undefined,
				name: account.displayName ?? undefined,
			});
		} else {
			setLocalUser(null);
		}
		state.value = account ? "offlineLocked" : "anonymous";
	}

	function noteSignedIn(): void {
		// An offline unlock is what authorizes navigation without a live
		// session; the cached-profile fallback (App.vue loadMe) must not
		// downgrade it, or the guard would start probing the session again.
		if (state.value !== "offlineUnlocked") state.value = "signedIn";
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
		setLocalUser(null);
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
