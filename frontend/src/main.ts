import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import { router } from "./lib/router";
import { applySavedServerUrl } from "./lib/serverConfig";
import { initAuth } from "./lib/auth";
import { useAnimationsStore } from "./stores/animations";
import { useConnectivityStore } from "./stores/connectivity";
import { useDebugModeStore } from "./stores/debugMode";
import { useSessionStore } from "./stores/session";
import { useThemeStore } from "./stores/theme";
import "./style.css";

async function bootstrap() {
	const pinia = createPinia();
	const app = createApp(App);
	app.use(pinia);

	// Apply the saved theme before anything async so the first paint already
	// uses it instead of flashing the default.
	useThemeStore(pinia).init();

	// Load the persisted debug flag before mount so debug consumers (repository
	// logging, etc.) read the stored value from the first render on.
	useDebugModeStore(pinia).load();

	// Load the persisted reduce-motion flag before mount so the first frame
	// already respects the user's animation preference.
	useAnimationsStore(pinia).load();

	// Restore the offline-account state before the router's first navigation so
	// the guard can correctly route a cold start (online session vs. locked/
	// unlocked offline device) instead of always assuming anonymous. Started
	// alongside the server-url read — the two touch different stores and do not
	// depend on each other, so overlapping them avoids one storage round trip
	// serialized behind the other.
	const sessionStore = useSessionStore(pinia);
	const restorePromise = sessionStore.restore().catch((error) => {
		// Without storage there is no offline mode; fall back to anonymous and
		// keep going so the app still renders (online sign-in still works).
		console.error("Could not restore offline session:", error);
	});

	// Pick the server this build talks to (a saved external/backup instance on
	// native, the serving instance on web) before SuperTokens reads any config.
	await applySavedServerUrl();

	// SuperTokens must be initialised before the router guard reads sessions.
	try {
		await initAuth();
	} catch (error) {
		console.error("SuperTokens initialisation failed:", error);
	}

	// Start connectivity tracking before mount so the offline banner and the
	// repository's cache fallback reflect the real network state immediately.
	const connectivity = useConnectivityStore(pinia);
	void connectivity.start();

	await restorePromise;

	app.use(router);
	app.mount("#app");

	// Repairs a reminder whose scheduled notification went missing (the
	// permission or the channel was turned off in system settings, or the OS
	// cleared app data). Imported here rather than at the top of the file so the
	// wiring — and the plugin it reaches for — stays out of the module graph the
	// app cannot start without, and started only once the app is already
	// interactive. A no-op on web.
	void import("./lib/reminders").then(({ wireReminders }) => wireReminders());
}

void bootstrap();
