import { defineStore } from "pinia";
import { computed, ref } from "vue";
import {
	getOfflineAccount,
	promptDeviceAuth,
	saveOfflineAccount,
	type OfflineAccount,
	type UnlockResult,
} from "@/lib/offlineAuth";
import { ensureLocalApi, isNative, setLocalUser } from "@/lib/localApi";
import type { AuthenticatedUser } from "@shared/trpc";

export const useSessionStore = defineStore("session", () => {
	const state = ref<
		"anonymous" | "signedIn" | "offlineLocked" | "offlineUnlocked"
	>("anonymous");
	const offlineAccount = ref<OfflineAccount | null>(null);
	// One-shot override that lets the auth screens render even while the device
	// is offline-unlocked, which the router guard would otherwise bounce back
	// to the journal. Set by Settings → Connect to a server; consumed
	// once a sign-in or sign-up succeeds.
	const preferServerSignIn = ref(false);

	const isOfflineUnlocked = computed(() => state.value === "offlineUnlocked");
	const isSignedIn = computed(() => state.value === "signedIn");
	const hasOfflineAccount = computed(() => offlineAccount.value !== null);
	// A device-local account has no server credentials, so it can never hold a
	// live session; screens use this to skip session probing and server calls.
	const isLocalAccount = computed(() => offlineAccount.value?.kind === "local");

	// Called once from main.ts before the router performs its first navigation,
	// so the route guard can decide where a cold start lands. The local store is
	// pointed at the offline account here too (a cheap field write), so an
	// offline-native boot can read the journal the moment the app unlocks; the
	// on-device router itself loads lazily on the first read.
	async function restore(): Promise<void> {
		const account = await getOfflineAccount();
		offlineAccount.value = account ?? null;
		setLocalUser(
			account
				? {
						sub: account.userId,
						username: account.username ?? undefined,
						name: account.displayName ?? undefined,
					}
				: null,
		);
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

	// Swaps in a record that was just written to storage, so the in-memory
	// identity never lags the persisted one. A profile fetch landing after a
	// sign-in uses this to replace the name-only record the sign-in wrote.
	function rememberOfflineAccount(account: OfflineAccount): void {
		offlineAccount.value = account;
	}

	async function unlockOffline(): Promise<UnlockResult> {
		if (state.value === "offlineUnlocked") return { ok: true };
		const result = await promptDeviceAuth();
		if (result.ok) {
			// Attach the device store before the caller navigates to a view that
			// reads it; the store was only targeted (not loaded) during restore.
			if (isNative()) await ensureLocalApi();
			state.value = "offlineUnlocked";
		}
		return result;
	}

	// Called right after a local account is created. The device authentication
	// happened in the login screen before creation; afterwards the state is
	// simply granted for this session (a later re-entry prompts again). Awaited
	// so the device store is attached before the caller navigates to a view
	// that reads it.
	async function activateLocalAccount(account: OfflineAccount): Promise<void> {
		offlineAccount.value = account;
		setLocalUser({
			sub: account.userId,
			username: account.username ?? undefined,
			name: account.displayName ?? undefined,
		});
		// Load the store now so it is attached before the caller navigates to a
		// view that reads it.
		if (isNative()) await ensureLocalApi();
		state.value = "offlineUnlocked";
	}

	// Replaces a device-local account with the server account it was attached
	// to (the sync target a successful sign-in just selected). App.loadMe
	// enriches the stored profile once the authenticated /me round-trips.
	async function attachServer(claims: AuthenticatedUser): Promise<void> {
		// Persist the server account's identity AND adopt it in memory: until
		// this ref is swapped, computations like isLocalAccount judge the old
		// device-local record and re-show the connect/sync affordances of a
		// local account even though the pref already reads "server".
		offlineAccount.value = await saveOfflineAccount({
			id: claims.sub,
			username: claims.username ?? null,
			email: null,
			fullName: claims.name ?? null,
			claims,
		});
		state.value = "signedIn";
	}

	function requestServerSignIn(): void {
		preferServerSignIn.value = true;
	}

	function consumeServerSignIn(): void {
		preferServerSignIn.value = false;
	}

	// Drops the offline account outright, leaving no way back into the device's
	// journal: the debug reset, which wipes the data too. Signing out and a
	// session dying both go through lockOffline instead, because the envelopes
	// are still on disk and the device lock is enough to reach them.
	async function clearAccount(): Promise<void> {
		offlineAccount.value = null;
		setLocalUser(null);
		state.value = "anonymous";
	}

	return {
		state,
		offlineAccount,
		isOfflineUnlocked,
		isSignedIn,
		hasOfflineAccount,
		isLocalAccount,
		preferServerSignIn,
		restore,
		noteSignedIn,
		lockOffline,
		rememberOfflineAccount,
		unlockOffline,
		activateLocalAccount,
		attachServer,
		requestServerSignIn,
		consumeServerSignIn,
		clearAccount,
	};
});
