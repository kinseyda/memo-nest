import { createRouter, createWebHashHistory } from "vue-router";
import { doesSessionExist } from "./auth";
import { unlockLocalStore } from "./localApi";
import { getLastJournalId, rememberLastJournal } from "./lastJournal";
import { getLastForm, rememberLastForm } from "./lastForm";
import { journalExists } from "./repository";
import { useConnectivityStore } from "@/stores/connectivity";
import { useSessionStore } from "@/stores/session";

// Views are code-split: each screen is a separate chunk fetched the first time
// its route is entered, so a launch only parses the shell plus the one view it
// lands on instead of all twelve.

// The guards below only need to know that a remembered journal is still there,
// so they ask for that alone instead of reading its whole config that the view
// they redirect to reads again. A failed read counts as "not there" and lets the
// guard fall through to the list or the picker.
async function journalIsAvailable(journalId: string): Promise<boolean> {
	try {
		return (await journalExists({ journalId })).exists;
	} catch {
		return false;
	}
}

export const router = createRouter({
	// Hash history works on web and inside Capacitor's file:// webviews alike.
	history: createWebHashHistory(),
	routes: [
		{ path: "/", redirect: "/entries" },
		{
			path: "/entries",
			name: "entries",
			component: () => import("../components/views/JournalListView.vue"),
			// The list exists to answer "which journal?", so a device that has
			// already answered it is reopened straight into that journal instead.
			// Resolving here, before the view is loaded or drawn, is what keeps
			// the list from flashing on the way through; the guard's reads are
			// covered by the boot spinner, so the user sees either the journal or
			// a spinner, never the grid. ?all=1 is the explicit request for the
			// grid ("Back to journals"), and a device that has never opened a
			// journal has nothing to reopen.
			beforeEnter: async (to) => {
				if (to.query.all === "1") return true;
				const lastJournalId = await getLastJournalId();
				// The remembered journal is gone, so the list is the only place
				// left to land.
				if (!lastJournalId || !(await journalIsAvailable(lastJournalId))) {
					return true;
				}
				// Replace, so backing out of the reopened journal skips the grid
				// the user never meant to stop on.
				return {
					name: "journalEntries",
					params: { journalId: lastJournalId },
					replace: true,
				};
			},
		},
		{
			path: "/journals",
			name: "journals",
			redirect: () => ({ name: "entries" }),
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
			path: "/entries/:journalId/form/:entryType/:formId?/:date?",
			name: "journalForm",
			component: () => import("../components/views/JournalFormView.vue"),
			props: true,
		},
		{
			path: "/data",
			name: "data",
			component: () => import("../components/views/DataView.vue"),
		},
		{
			path: "/config",
			name: "config",
			component: () => import("../components/views/FormConfigView.vue"),
			// Configuration is a journal the device already chose, exactly like
			// the entries list. A remembered form reopens straight into its
			// editor; otherwise the remembered journal opens on its forms
			// overview. ?all=1 is the explicit request for the picker.
			beforeEnter: async (to) => {
				if (to.query.all === "1") return true;
				const lastForm = await getLastForm();
				if (lastForm && (await journalIsAvailable(lastForm.journalId))) {
					return {
						name: "formEditor",
						params: {
							journalId: lastForm.journalId,
							kind: lastForm.kind,
							formId: lastForm.formId,
						},
						replace: true,
					};
				}
				const lastJournalId = await getLastJournalId();
				// The remembered journal is gone, so the picker is the only place
				// left to land.
				if (!lastJournalId || !(await journalIsAvailable(lastJournalId))) {
					return true;
				}
				return {
					name: "formConfig",
					params: { journalId: lastJournalId },
					replace: true,
				};
			},
		},
		{
			path: "/config/:journalId",
			name: "formConfig",
			component: () => import("../components/views/FormConfigView.vue"),
			props: true,
		},
		{
			path: "/config/:journalId/:kind/:formId",
			name: "formEditor",
			component: () => import("../components/views/FormEditorView.vue"),
			props: true,
		},
		{
			path: "/settings",
			name: "settings",
			component: () => import("../components/views/SettingsView.vue"),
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
// the record of which journal the user is working in; the journals entry
// reopens it.
router.afterEach((to) => {
	const journalId = to.params.journalId;
	if (typeof journalId !== "string" || journalId === "") return;
	void rememberLastJournal(journalId);
	// Only the editor carries all three ids, so the entries routes keep the
	// journal pointer without claiming a form.
	const kind = to.params.kind;
	const formId = to.params.formId;
	if (
		(kind === "daily" || kind === "quick") &&
		typeof formId === "string" &&
		formId
	) {
		void rememberLastForm({ journalId, kind, formId });
	}
});

// Emailed reset links arrive as #/reset-password?token=… in the hash query so
// the token never reaches server logs; both the guard and the reset view read
// it from there.
export function getResetToken(): string | null {
	const [, query = ""] = window.location.hash.split("?");
	return new URLSearchParams(query).get("token");
}

// SuperTokens' doesSessionExist() refreshes an expired token over the network
// with no timeout of its own; awaited directly it would stall navigation for
// the platform's full TCP connect timeout against an unreachable backend.
const SESSION_PROBE_TIMEOUT_MS = 2_500;

// How long a protected route will wait for that probe before showing the
// sign-in screen. A reachable backend answers well inside this, so a signed-in
// user still lands straight on their journal; an unreachable one no longer
// costs a frozen shell for the probe's full timeout.
const SESSION_GRACE_MS = 400;

// A device with no cached account is anonymous as far as this build can tell:
// there is no journal to land on either way, so there is nothing to wait for.
// The probe still runs, and its background continuation upgrades the landing to
// the journal if a live session turns out to exist (e.g. a fresh install whose
// cookies survived but whose offline account was never written).
const SESSION_ANON_GRACE_MS = 0;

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

// Whether this device holds a live session. Concurrent callers share a single
// round trip, but the result is deliberately not cached beyond that: signing in
// or out has to be visible to the very next navigation, and a launch-long memo
// would keep answering a cold start's "no session" to a user who has since
// signed in.
let inFlightProbe: Promise<boolean> | undefined;

function probeSession(): Promise<boolean> {
	if (inFlightProbe) return inFlightProbe;
	const connectivity = useConnectivityStore();
	// A device-local account can never hold a SuperTokens session, so probing
	// it only burns a network round-trip before falling back to the unlock.
	const probe =
		connectivity.isOnline && !useSessionStore().isLocalAccount
			? checkSessionOnline()
			: Promise.resolve(false);
	inFlightProbe = probe;
	void probe.finally(() => {
		if (inFlightProbe === probe) inFlightProbe = undefined;
	});
	return probe;
}

// Resolves with the probe's answer if it beats the grace period, and false once
// the grace period passes, leaving the probe running for the caller to follow.
async function settleWithinGrace(
	probe: Promise<boolean>,
	graceMs: number,
): Promise<boolean> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			probe,
			new Promise<boolean>((resolve) => {
				timer = setTimeout(() => resolve(false), graceMs);
			}),
		]);
	} finally {
		if (timer !== undefined) clearTimeout(timer);
	}
}

// The first navigation of a launch is the only one that can stall for seconds:
// it is the only navigation that has to discover a session before it knows
// whether the user is allowed past. Later ones re-probe and wait, which by then
// is a round trip the user is waiting on by choice.
let coldStartPending = true;

router.beforeEach(async (to) => {
	const resetToken = getResetToken();
	if (resetToken && to.name !== "resetPassword") {
		// Keep the hash query: SuperTokens reads the token from there through the
		// EmailPassword override in auth.ts.
		return { name: "resetPassword", query: to.query };
	}

	const sessionStore = useSessionStore();
	const isColdStart = coldStartPending;
	coldStartPending = false;

	// An offline unlock counts as signed-in for routing, so a device that was
	// unlocked offline is never kicked back to the login screen on navigation.
	// A store-level "signedIn" likewise authorizes directly — a just-completed
	// attach turns the account into a server one (kind "server") before any
	// probe has run, and bouncing that user back to /sign-in would strand them
	// right after they linked their journal.
	if (sessionStore.isSignedIn || sessionStore.isOfflineUnlocked) {
		// Settings → Connect to a server asks for the connect screen
		// explicitly; let it through even though an authorized user would
		// otherwise be sent straight back to the journal.
		if (
			to.meta.public === true &&
			!sessionStore.preferServerSignIn &&
			to.name !== "resetPassword"
		) {
			return { name: "entries" };
		}
		return true;
	}

	// An unauthorized launch has nothing to protect: the local store is still
	// closed, and a cached account can only be opened by the device unlock on
	// the sign-in screen. So a public route needs no session check at all, and
	// asking for one only froze the shell on a cold start.
	if (to.meta.public === true) {
		return true;
	}

	// A protected route is the only place the outcome decides what the user
	// sees, and so the only place a launch can afford to wait.
	if (isColdStart) {
		// Give the probe a short grace period, so a reachable backend still lands
		// straight on the journal, then continue to sign-in instead of holding the
		// navigation for the probe's full timeout against an unreachable one. A
		// device with no cached account has nothing to land on, so it waits only
		// for a probe that can already answer without the network.
		const graceMs = sessionStore.hasOfflineAccount
			? SESSION_GRACE_MS
			: SESSION_ANON_GRACE_MS;
		if (await settleWithinGrace(probeSession(), graceMs)) {
			await unlockLocalStore();
			return true;
		}
		// The probe is still in flight. Once it lands, take the user to their
		// journal — unless they authorized some other way in the meantime, or
		// left the public screens, in which case their own navigation wins.
		void probeSession().then(async (live) => {
			if (!live) return;
			if (sessionStore.isSignedIn || sessionStore.isOfflineUnlocked) return;
			if (router.currentRoute.value.meta.public !== true) return;
			await unlockLocalStore();
			await router.replace({ name: "entries" });
		});
		return { name: "signIn" };
	}

	if (await probeSession()) {
		// A live session with no cached offline account (fresh install, or the
		// offline account was cleared) leaves the local caller detached; pin it
		// to the session user before any view reads the store.
		await unlockLocalStore();
		return true;
	}

	return { name: "signIn" };
});
