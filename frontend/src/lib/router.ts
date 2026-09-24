import { createRouter, createWebHashHistory } from "vue-router";
import { doesSessionExist } from "./auth";
import { unlockLocalStore } from "./localApi";
import { useSessionStore } from "@/stores/session";
import JournalListView from "../components/views/JournalListView.vue";
import JournalEntriesView from "../components/views/JournalEntriesView.vue";
import JournalEntryDetailView from "../components/views/JournalEntryDetailView.vue";
import JournalFormView from "../components/views/JournalFormView.vue";
import ReportsView from "../components/views/ReportsView.vue";
import FormConfigView from "../components/views/FormConfigView.vue";
import AccountSettingsView from "../components/views/AccountSettingsView.vue";
import LoginView from "../components/views/LoginView.vue";
import SignUpView from "../components/views/SignUpView.vue";
import ForgotPasswordView from "../components/views/ForgotPasswordView.vue";
import ResetPasswordView from "../components/views/ResetPasswordView.vue";

export const router = createRouter({
	// Hash history works on web and inside Capacitor's file:// webviews alike.
	history: createWebHashHistory(),
	routes: [
		{ path: "/", redirect: "/entries" },
		{ path: "/entries", name: "entries", component: JournalListView },
		{
			path: "/entries/:journalId",
			name: "journalEntries",
			component: JournalEntriesView,
			props: true,
		},
		{
			path: "/entries/:journalId/:dayRecordId",
			name: "journalEntryDetail",
			component: JournalEntryDetailView,
			props: true,
		},
		{
			path: "/entries/:journalId/form/:entryType",
			name: "journalForm",
			component: JournalFormView,
			props: true,
		},
		{ path: "/reports", name: "reports", component: ReportsView },
		{ path: "/config", name: "config", component: FormConfigView },
		{ path: "/account", name: "account", component: AccountSettingsView },
		{
			path: "/sign-in",
			name: "signIn",
			component: LoginView,
			meta: { public: true },
		},
		{
			path: "/sign-up",
			name: "signUp",
			component: SignUpView,
			meta: { public: true },
		},
		{
			path: "/forgot-password",
			name: "forgotPassword",
			component: ForgotPasswordView,
			meta: { public: true },
		},
		{
			path: "/reset-password",
			name: "resetPassword",
			component: ResetPasswordView,
			meta: { public: true },
		},
	],
});

// Emailed reset links arrive as /reset-password?token=… in the real query
// string (ignored by hash history); both the guard and the reset view read the
// token from there.
export function getResetToken(): string | null {
	return new URLSearchParams(window.location.search).get("token");
}

router.beforeEach(async (to) => {
	const resetToken = getResetToken();
	if (resetToken && to.name !== "resetPassword") {
		// supertokens-web-js reads the token from the query string itself. Left
		// as-is, so all reads agree on where the token lives.
		return { name: "resetPassword" };
	}

	let hasSession = false;
	try {
		hasSession = await doesSessionExist();
	} catch {
		hasSession = false;
	}

	// An offline unlock counts as signed-in for routing, so a device that was
	// unlocked offline is never kicked back to the login screen on navigation.
	const sessionStore = useSessionStore();
	const authorized = hasSession || sessionStore.isOfflineUnlocked;

	// A cold start with a live session but no cached offline account (fresh
	// install, or the offline account was cleared) leaves the local caller
	// detached; pin it to the session user before any view reads the store.
	if (hasSession) {
		await unlockLocalStore();
	}

	const isPublic = to.meta.public === true;
	if (isPublic) {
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
