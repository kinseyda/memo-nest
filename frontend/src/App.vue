<script lang="ts">
import { defineComponent } from "vue";
import { onSessionExpired } from "./lib/auth";
import { errorMessage } from "./lib/errors";
import { getMe } from "./lib/repository";
import { syncEngine } from "./lib/sync";
import { setLocalUser } from "./lib/localApi";
import { saveOfflineAccount, type OfflineAccount } from "./lib/offlineAuth";
import { useConnectivityStore } from "./stores/connectivity";
import { useSessionStore } from "./stores/session";
import type { MePayload } from "@shared/router";
import AppLayout from "./components/layouts/AppLayout.vue";
import SyncControl from "./components/SyncControl.vue";
import { Toaster } from "@/components/ui/sonner";
import "vue-sonner/style.css";

type AuthState = "initializing" | "ready";

// The profile view of a cached offline record: the same fields /me returns,
// minus anything that needs a round-trip to fill in.
function meFromRecord(account: OfflineAccount): MePayload {
	return {
		id: account.userId,
		username: account.username,
		email: null,
		fullName: account.displayName,
		claims: { sub: account.userId },
	};
}

export default defineComponent({
	name: "App",
	components: { AppLayout, SyncControl, Toaster },
	data() {
		return {
			state: "initializing" as AuthState,
			me: null as MePayload | null,
			meError: null as string | null,
			sessionStore: useSessionStore(),
		};
	},
	computed: {
		isPublicRoute() {
			return this.$route.meta.public === true;
		},
		displayName() {
			return (
				this.me?.username ??
				this.me?.fullName ??
				this.me?.email ??
				this.me?.id ??
				"Account"
			);
		},
	},
	watch: {
		// Crossing from a public route into the app is the auth boundary, so this
		// is where the profile is (re)fetched for the layout header. It is
		// deliberately unconditional: the profile can describe a different user
		// than the one now signed in — after linking a device-local journal to a
		// server account the previous owner is still cached — and skipping the
		// fetch on the strength of a stale profile left the app greeting the
		// former account, and the unlock screen with no name for the new one.
		// Navigation between two non-public routes never fires this.
		"$route.meta.public"(isPublic: boolean | undefined) {
			if (!isPublic) {
				this.loadMe();
			}
		},
	},
	mounted() {
		onSessionExpired(() => {
			this.me = null;
			// Keep the offline account: the envelopes are still on disk, so a
			// relaunch should be able to unlock them with the device lock.
			this.sessionStore.lockOffline();
			this.$router.push({ name: "signIn" });
		});

		this.bootstrap();
	},
	methods: {
		async bootstrap() {
			// initAuth already ran in main.ts before the app was mounted.
			this.state = "ready";
			const connectivity = useConnectivityStore();
			await connectivity.start();
			await syncEngine.restore();
			// Wire the online/foreground/poll triggers up front: a boot straight
			// into a public route (e.g. the login page) would otherwise never call
			// syncNow and those listeners would never attach.
			syncEngine.wire();
			if (this.$route.meta.public !== true) {
				await this.loadMe();
			}
		},
		async loadMe() {
			this.meError = null;
			this.me = null;
			const account = this.sessionStore.offlineAccount;
			// A device-local account has no server profile to fetch; the cached
			// record is the whole identity and must not be persisted over as a
			// fake server account (getMe would not reach a server anyway).
			if (account?.kind === "local") {
				this.me = meFromRecord(account);
				return;
			}
			// A server account's cached record already carries every field the
			// profile is used for, so start from it: a launch with no working
			// link then shows the right account and a journal served from the
			// device store, instead of an error banner over a usable screen.
			if (account) {
				this.me = meFromRecord(account);
			}
			try {
				this.me = await getMe();
			} catch (error) {
				// Only a device with nothing cached is genuinely without a
				// profile; with a record the launch is usable offline, which is
				// the whole point of having cached one.
				if (account) return;
				console.error("Failed to load auth data:", error);
				this.meError = errorMessage(error);
				return;
			}
			// Persist the profile for offline unlock and signal that the router
			// guard can treat this device as signed-in. A failure to persist is
			// not a profile-load failure — this session still works online.
			this.sessionStore.noteSignedIn();
			await setLocalUser(this.me.claims);
			try {
				this.sessionStore.rememberOfflineAccount(
					await saveOfflineAccount(this.me),
				);
			} catch (error) {
				console.error("Could not persist offline account:", error);
			}
		},
	},
});
</script>

<template>
	<div class="min-h-screen bg-background">
		<div
			v-if="state === 'initializing'"
			class="flex min-h-screen items-center justify-center"
		>
			<p class="text-lg text-muted-foreground">Loading…</p>
		</div>

		<div v-else>
			<!-- Public pages (sign-in, sign-up, reset) render their own shell. -->
			<RouterView v-if="isPublicRoute" />

			<div v-else class="flex h-dvh flex-col">
				<div
					v-if="meError"
					class="border-b border-amber-700 bg-amber-500/10 px-6 py-3 text-sm text-amber-700 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-300"
				>
					Could not load auth data from the API: {{ meError }}
				</div>

				<AppLayout>
					<!-- The slot's Component is undefined until the route's chunk
					     has loaded and the guard has ruled on the navigation, so
					     this shows progress instead of an empty content area on a
					     cold start. -->
					<RouterView v-slot="{ Component }">
						<component :is="Component" v-if="Component" />
						<p v-else class="text-muted-foreground">Loading…</p>
					</RouterView>
				</AppLayout>
			</div>
		</div>

		<Toaster position="top-center" richColors />
	</div>
</template>
