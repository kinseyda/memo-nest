<script lang="ts">
import { defineComponent, onBeforeUnmount } from "vue";
import { onSessionExpired, signOutUser } from "./lib/auth";
import { getMe } from "./lib/repository";
import { syncEngine } from "./lib/sync";
import { setLocalUser } from "./lib/localApi";
import { clearOfflineAccount, saveOfflineAccount } from "./lib/offlineAuth";
import { useConnectivityStore } from "./stores/connectivity";
import { useLayoutStore } from "./stores/layout";
import { useSessionStore } from "./stores/session";
import type { MePayload } from "../../shared/router";
import HorizontalLayout from "./components/layouts/HorizontalLayout.vue";
import VerticalLayout from "./components/layouts/VerticalLayout.vue";
import SyncStatus from "./components/SyncStatus.vue";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import "vue-sonner/style.css";

type AuthState = "initializing" | "ready";

export default defineComponent({
	components: { HorizontalLayout, VerticalLayout, SyncStatus, Toaster, Button },
	data() {
		return {
			state: "initializing" as AuthState,
			me: null as MePayload | null,
			meError: null as string | null,
			sessionStore: useSessionStore(),
		};
	},
	computed: {
		currentLayout() {
			const layoutStore = useLayoutStore();
			return layoutStore.layout === "vertical" ? VerticalLayout : HorizontalLayout;
		},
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
		// After signing in (or back), fetch the profile for the layout header
		// and converge the device store with the server now that a (local)
		// session is live.
		"$route.meta.public"(isPublic: boolean | undefined) {
			if (!isPublic) {
				if (!this.me) {
					this.loadMe();
				}
				void syncEngine.syncNow();
			}
		},
	},
	mounted() {
		const layoutStore = useLayoutStore();
		layoutStore.update();
		const onResize = () => layoutStore.update();
		window.addEventListener("resize", onResize);
		onBeforeUnmount(() => {
			window.removeEventListener("resize", onResize);
		});

		onSessionExpired(() => {
			this.me = null;
			// Keep the offline account so an offline relaunch can still be
			// unlocked; only an explicit sign-out wipes it.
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
			// Kick a background sync now that we know a session is live: flush
			// anything queued from an offline session, then refresh the cache.
			void syncEngine.syncNow();
		}
	},
		async loadMe() {
			this.meError = null;
			this.me = null;
			try {
				this.me = await getMe();
			} catch (error) {
				// OfflineCacheMissError (and any surprise auth failure) still
				// surfaces so the user knows the profile is unavailable.
				console.error("Failed to load auth data:", error);
				this.meError = error instanceof Error ? error.message : String(error);
				return;
			}
			// Persist the profile for offline unlock and signal that the router
			// guard can treat this device as signed-in. A failure to persist is
			// not a profile-load failure — this session still works online.
			this.sessionStore.noteSignedIn();
			setLocalUser(this.me.claims);
			try {
				await saveOfflineAccount(this.me);
			} catch (error) {
				console.error("Could not persist offline account:", error);
			}
		},
		async signOut() {
			try {
				await signOutUser();
			} finally {
				this.me = null;
				await clearOfflineAccount();
				this.sessionStore.clearAccount();
				this.$router.push({ name: "signIn" });
			}
		},
	},
});
</script>

<template>
<div class="min-h-screen bg-background">
		<div v-if="state === 'initializing'" class="flex min-h-screen items-center justify-center">
			<p class="text-lg text-muted-foreground">Loading…</p>
		</div>

		<div v-else>
			<!-- Public pages (sign-in, sign-up, reset) render their own shell. -->
			<RouterView v-if="isPublicRoute" />

			<div v-else class="flex min-h-screen flex-col">
				<div
					v-if="meError"
					class="border-b border-amber-700 bg-amber-500/10 px-6 py-3 text-sm text-amber-700 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-300"
				>
					Could not load auth data from the API: {{ meError }}
				</div>

				<component :is="currentLayout">
					<template #header-actions>
						<SyncStatus />
						<span v-if="me" class="text-sm text-muted-foreground">
							{{ displayName }}
						</span>
						<Button
							variant="outline-muted"
							@click="signOut">
							Sign out
						</Button>
					</template>
					<RouterView />
				</component>
			</div>
		</div>

		<Toaster position="top-center" richColors />
	</div>
</template>