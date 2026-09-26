import { createRouter, createWebHashHistory } from "vue-router";
import { doesSessionExist } from "./auth";
import { unlockLocalStore } from "./localApi";
import { rememberLastJournal } from "./lastJournal";
import { useConnectivityStore } from "@/stores/connectivity";
import { useSessionStore } from "@/stores/session";

// Views are code-split: each screen is a separate chunk fetched the first time
// its route is entered, so a launch only parses the shell plus the one view it
// lands on instead of all twelve.

export const router = createRouter({
	// Hash history works on web and inside Capacitor's file:// webviews alike.
	history: createWebHashHistory(),
	routes: [
		{ path: "/", redirect: "/entries" },
		{
			path: "/entries",
			name: "entries",
			component: () => import("../components/views/JournalListView.vue"),
		},
		{
			path: "/entries/:journalId",
			name: "journalEntries",
			component: () => import("../components/views/JournalEntriesView.vue"),
			props: true,
		},
		{
			path: "/entries/:journalId/:dayRecordId",
			name: "journalEntryDetail",
			component: () => import("../components/views/JournalEntryDetailView.vue"),
			props: true,
		},
		{
			path: "/entries/:journalId/form/:entryType",
			name: "journalForm",
			component: () => import("../components/views/JournalFormView.vue"),
			props: true,
		},
		{
			path: "/reports",
			name: "reports",
			component: () => import("../components/views/ReportsView.vue"),
		},
		{
			path: "/config",
			name: "config",
			component: () => import("../components/views/FormConfigView.vue"),
		},
		{
			path: "/account",
			name: "account",
			component: () => import("../components/views/AccountSettingsView.vue"),
		},
		{
			path: "/sign-in",
			name: "signIn",
			component: () => import("../components/views/LoginView.vue"),
			meta: { public: true },
		},
		{
			path: "/sign-up",
			name: "signUp",
			component: () => import("../components/views/SignUpView.vue"),
			meta: { public: true },
		},
		{
			path: "/connect-server",
			name: "connectServer",
			component: () => import("../components/views/ConnectServerView.vue"),
			meta: { public: true },
		},
		{
			path: "/forgot-password",
			name: "forgotPassword",
			component: () => import("../components/views/ForgotPasswordView.vue"),
			meta: { public: true },
		},
		{
			path: "/reset-password",
			name: "resetPassword",
			component: () => import("../components/views/ResetPasswordView.vue"),
			meta: { public: true },
		},
	],
});

// Any route carrying a journal id puts that journal on screen, so it doubles as
// the record of which journal the user is working in; the journals list resumes
// into it.
router.afterEach((to) => {
	const journalId = to.params.journalId;
	if (typeof journalId === "string" && journalId !== "") {
		void rememberLastJournal(journalId);
	}
});

// Emailed reset links arrive as /reset-password?token=… in the real query
// string (ignored by hash history); both the guard and the reset view read the
// token from there.
export function getResetToken(): string | null {
	return new URLSearchParams(window.location.search).get("token");
}

// SuperTokens' doesSessionExist() refreshes an expired token over the network
// with no timeout of its own; awaited directly it would stall navigation for
// the platform's full TCP connect timeout against an unreachable backend.
const SESSION_PROBE_TIMEOUT_MS = 2_500;

async function checkSessionOnline(): Promise<boolean> {
	const connectivity = useConnectivityStore();
	let timedOut = false;
	const result = await Promise.race([
		doesSessionExist().catch(() => {
			// A rejected probe (as opposed to a clean "no session" false) means
			// the refresh attempt hit the network; classify offline so later
			// navigation never waits on it again.
			connectivity.markOffline();
			return false;
		}),
		new Promise<boolean>((resolve) => {
			setTimeout(() => {
				timedOut = true;
				resolve(false);
			}, SESSION_PROBE_TIMEOUT_MS);
		}),
	]);
	if (timedOut) connectivity.markOffline();
	return result;
}

router.beforeEach(async (to) => {
	const resetToken = getResetToken();
	if (resetToken && to.name !== "resetPassword") {
		// supertokens-web-js reads the token from the query string itself. Left
		// as-is, so all reads agree on where the token lives.
		return { name: "resetPassword" };
	}

	const connectivity = useConnectivityStore();
	const sessionStore = useSessionStore();

	// Classify the link and check the session together rather than in series.
	// The two probes are independent and both bounded, so awaiting them one
	// after the other made a cold start pay two round-trips back to back — and
	// against a dead backend, up to PROBE_TIMEOUT_MS of link classification
	// followed by up to SESSION_PROBE_TIMEOUT_MS more on the session. Run
	// together they cost a single round-trip when the backend is reachable, and
	// only the longer of the two timeouts when it is not.
	// A device-local account can never hold a SuperTokens session, so probing
	// it only burns a network round-trip before falling back to the unlock.
	const sessionProbe =
		connectivity.isOnline && !sessionStore.isLocalAccount
			? checkSessionOnline()
			: Promise.resolve(false);
	const [, hasSession] = await Promise.all([connectivity.ready, sessionProbe]);

	// An offline unlock counts as signed-in for routing, so a device that was
	// unlocked offline is never kicked back to the login screen on navigation.
	// A store-level "signedIn" likewise authorizes directly: the probe can be
	// skipped when the link is classed offline, and a just-completed attach
	// turns the account into a server one (kind "server") before the session
	// probe has run — bouncing that user back to /sign-in would strand them
	// right after they linked their journal.
	const authorized =
		hasSession || sessionStore.isSignedIn || sessionStore.isOfflineUnlocked;

	// A cold start with a live session but no cached offline account (fresh
	// install, or the offline account was cleared) leaves the local caller
	// detached; pin it to the session user before any view reads the store.
	if (hasSession) {
		await unlockLocalStore();
	}

	const isPublic = to.meta.public === true;
	if (isPublic) {
		// Account settings → Connect to a server asks for the connect screen
		// explicitly; let it through even though an offline-unlocked device
		// would otherwise be sent straight back to the journal.
		if (sessionStore.preferServerSignIn) {
			return true;
		}
		if (authorized && to.name !== "resetPassword") {
			return { name: "entries" };
		}
		return true;
	}
	if (!authorized) {
		return { name: "signIn" };
	}
	return true;
});
