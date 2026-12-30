<script lang="ts">
import { defineComponent } from "vue";
import { onSessionExpired } from "./lib/auth";
import { errorMessage } from "./lib/errors";
import { getMe } from "./lib/repository";
import { discardServerChangedNotice } from "./lib/serverConfig";
import { syncEngine } from "./lib/sync";
import { startScreenTour } from "./lib/tutorial";
import type { TourScreen } from "./lib/tutorial";
import { ensureLocalApi, isNative, setLocalUser } from "./lib/localApi";
import { saveOfflineAccount, type OfflineAccount } from "./lib/offlineAuth";
import { useAnimationsStore } from "./stores/animations";
import { useConnectivityStore } from "./stores/connectivity";
import { useSessionStore } from "./stores/session";
import type { MePayload } from "@shared/router";
import AppLayout from "./components/layouts/AppLayout.vue";
import SyncControl from "./components/SyncControl.vue";
import { Toaster } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import "vue-sonner/style.css";
import {
	AnimatePresence,
	MotionConfig,
	DEFAULT_TRANSITION,
	INSTANT_TRANSITION,
} from "./lib/motion";
import type { Transition } from "./lib/motion";

// Which tour belongs to each route. The configuration picker and overview share
// one tour; the form editor has its own, for the second part of the
// configuration area.
const ROUTE_TOURS: Record<string, TourScreen> = {
	entries: "journals",
	journalEntries: "entries",
	config: "config",
	formConfig: "config",
	formEditor: "formEditor",
};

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
	components: {
		AnimatePresence,
		AppLayout,
		SyncControl,
		Toaster,
		Spinner,
		MotionConfig,
	},
	data() {
		return {
			// False until the first navigation has been ruled on, so the app
			// layout is not built for a route nothing is on yet.
			booted: false,
			me: null as MePayload | null,
			meError: null as string | null,
			sessionStore: useSessionStore(),
			// The setting drives the root MotionConfig below: components that
			// mount or re-animate after the toggle read the effective mode.
			animationsStore: useAnimationsStore(),
		};
	},
	computed: {
		isPublicRoute() {
			return this.$route.meta.public === true;
		},
		// The seed of every animation in the app: components omit their own
		// transitions so this one governs. A zero-duration transition while the
		// user has animations disabled snaps each value to its target instead of
		// tweening, which covers opacity as well as transforms.
		motionTransition(): Transition {
			return this.animationsStore.disabled
				? INSTANT_TRANSITION
				: DEFAULT_TRANSITION;
		},
		// "always" additionally snaps positional values (opacity excluded) that
		// were given an explicit transition, and "user" keeps respecting the OS
		// reduced-motion preference on its own.
		reducedMotion(): "user" | "always" {
			return this.animationsStore.disabled ? "always" : "user";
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
		// The tour starts on the Journals screen, so a user who lands elsewhere
		// (for example after replaying it from Settings) gets it on arrival.
		"$route.name"() {
			void this.maybeStartTour();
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
			//
			// The mount deliberately happens without waiting for the first
			// navigation, so at this point the current route is still the
			// un-matched start location and reports no meta. Reading
			// `meta.public` from it would answer "not public" for a launch that
			// is about to land on sign-in, which built the whole app layout for a
			// screen nobody sees - and because the layout picks its nav surface
			// by viewport width at paint time, the user watched it change from
			// the desktop sidebar to the nav dock as the WebView's width settled.
			// Waiting for the guard's ruling means the first thing drawn is the
			// one the user ends up looking at.
			await this.$router.isReady();
			this.booted = true;
			// A server switch made while signed in restarts into the journal,
			// where no screen shows the switch notice. Drop it here so a later
			// sign-out does not announce the host from that earlier session.
			if (this.$route.meta.public !== true) {
				await discardServerChangedNotice();
			}
			const connectivity = useConnectivityStore();
			await connectivity.start();
			await syncEngine.restore();
			// Wire the online/foreground/poll triggers up front: a boot straight
			// into a public route (e.g. the login page) would otherwise never call
			// syncNow and those listeners would never attach.
			syncEngine.wire();
			// The watcher above only fires when `meta.public` changes value, and a
			// non-public route leaves it undefined on both the start location and
			// the settled route — so the landing view needs the fetch asked for
			// directly. Read after the guard has ruled, so a launch that ends on
			// the public screens never pays for a profile it will not show.
			if (this.$route.meta.public !== true) {
				await this.loadMe();
				await this.maybeStartTour();
			}
		},
		// Offers each screen's tour once per device. The tour module waits for its
		// screen's anchor so a view still loading its data is not skipped; a
		// navigation away cancels the wait.
		async maybeStartTour() {
			if (!this.booted || this.isPublicRoute) return;
			const routeName = this.$route.name;
			if (typeof routeName !== "string") return;
			const screen = ROUTE_TOURS[routeName];
			if (!screen) return;
			const path = this.$route.fullPath;
			await startScreenTour(
				screen,
				() => this.$route.fullPath !== path || this.isPublicRoute,
			);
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
			setLocalUser(this.me.claims);
			// The store is targeted but not loaded; load it now, before the
			// landing view reads the journal. Only native builds have one.
			if (isNative()) await ensureLocalApi();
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
	<MotionConfig :reduced-motion="reducedMotion" :transition="motionTransition">
		<div class="min-h-screen bg-background">
			<!-- Held outside the layout on purpose: the placeholder replaces the app
		     shell, so no nav surface is mounted for a route the user is not on. -->
			<div v-if="!booted" class="flex min-h-screen items-center justify-center">
				<Spinner class="size-8 text-muted-foreground" />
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
					     has loaded, so a navigation between two views the user is
					     already authorized for shows progress here rather than an
					     empty content area. AnimatePresence keys the view by route
					     so leaving one screen reverses it (and its FABs) out while
					     the next fades in; mode="wait" keeps the two from stacking
					     in the scroll container. -->
						<RouterView v-slot="{ Component, route }">
							<AnimatePresence mode="wait">
								<component
									:is="Component"
									v-if="Component"
									:key="route.name ?? route.path"
								/>
								<p v-else key="__loading" class="text-muted-foreground">
									Loading…
								</p>
							</AnimatePresence>
						</RouterView>
					</AppLayout>
				</div>
			</div>

			<Toaster position="top-center" richColors />
		</div>
	</MotionConfig>
</template>
