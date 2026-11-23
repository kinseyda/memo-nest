import { getBackendUrl, setBackendUrl } from "./auth";
import { isNative } from "./platform";
import {
	getPref,
	getServerUrlSetting,
	removePref,
	saveServerUrlSetting,
	setPref,
} from "./preferences";
import { toast } from "vue-sonner";

// On web the app always talks to the same instance that served the page, so
// the server choice is a native-only concept. Native builds let the user pick
// an external/backup instance from the login screen; the choice is persisted
// and reapplied on every boot before anything talks to a server.

const SERVER_URL_PATTERN = /^https?:\/\/[^/]+/i;

// How long the reconnect notice stays up before the page restarts. Long enough
// to read on a phone, short enough not to feel like a hang.
const RELOAD_NOTICE_MS = 1_200;

// How long to wait after asking the WebView to reload before concluding the
// restart never happened. A reload unloads the page (killing its timers), so
// this only fires when the call was swallowed and the user would otherwise be
// left on a re-enabled form with no explanation.
const RELOAD_WATCHDOG_MS = 3_000;

// One-shot notice consumed by the sign-in screen after a server-switch
// restart, so the reopened form says what happened instead of looking like a
// failed attempt.
const SERVER_CHANGED_KEY = "serverJustChanged";

function normalizeServerUrl(url: string): string {
	return url.trim().replace(/\/+$/, "");
}

export interface ServerUrlSubmitResult {
	reload: boolean;
	error?: string;
}

// Applies the saved server before SuperTokens initialises so auth and the
// tRPC API agree on one host for the whole session.
export async function applySavedServerUrl(): Promise<void> {
	if (!isNative()) return;
	const saved = await getServerUrlSetting();
	if (saved) setBackendUrl(normalizeServerUrl(saved));
}

// Called by the login/sign-up submit before anything else. Returns
// reload=true when the URL changed and the app restarted against it (the
// caller should abort its submit); error carries a message that also aborts.
export async function saveServerUrlForNextBoot(
	url: string,
): Promise<ServerUrlSubmitResult> {
	if (!isNative()) return { reload: false };
	const next = normalizeServerUrl(url);
	if (next === getBackendUrl()) return { reload: false };
	if (!SERVER_URL_PATTERN.test(next)) {
		return {
			reload: false,
			error: "Enter a valid server address, like http://192.168.1.10:3000.",
		};
	}
	await saveServerUrlSetting(next);
	await setPref(SERVER_CHANGED_KEY, next).catch(() => {});
	// SuperTokens freezes apiDomain when the recipe initialises, so a new host
	// can only take effect from a fresh page. Announce the restart before it
	// happens: the submit ends here without an error, so without a message the
	// button just springs back and the reload looks like a dead button. The
	// short pause gives the toast a frame to paint before the page unloads.
	// The toast names the next step because the restart drops the user back on
	// this same form, where they sign in against the new host.
	toast.info(`Connecting to ${next}. Sign in again when the app reopens.`);
	await new Promise((resolve) => setTimeout(resolve, RELOAD_NOTICE_MS));
	try {
		location.reload();
	} catch {
		toast.error(`Could not restart. Reopen the app, then sign in to ${next}.`);
		return { reload: true };
	}
	// A reload unloads the page and kills its timers, so this only fires when
	// the call was swallowed: without it the button just re-enables with no
	// failure message, which is indistinguishable from a silent login failure.
	setTimeout(() => {
		toast.error(`The app did not restart. Reopen it, then sign in to ${next}.`);
	}, RELOAD_WATCHDOG_MS);
	return { reload: true };
}

// Reads and clears the one-shot notice, returning the new host or null when no
// switch happened.
async function takeServerChangedNotice(): Promise<string | null> {
	const next = await getPref<string | null>(SERVER_CHANGED_KEY, null).catch(
		() => null,
	);
	if (next === null) return null;
	await removePref(SERVER_CHANGED_KEY).catch(() => {});
	return next;
}

// Announces a server switch on the public screen the restart landed on, so the
// reopened form says which host it now points at instead of reading as a
// silent login failure.
export async function showServerChangedNotice(): Promise<void> {
	const next = await takeServerChangedNotice();
	if (next === null) return;
	toast.info(`Now connecting to ${next}. Please sign in.`);
}

// Drops a notice no screen will show: a switch made while signed in restarts
// into the journal, and an unread notice would surface at the next sign-out
// naming a host the user has long since moved on from.
export async function discardServerChangedNotice(): Promise<void> {
	await removePref(SERVER_CHANGED_KEY).catch(() => {});
}

// Shared by the sign-in and sign-up submit paths. Returns false when the caller
// should abort the submit: either the server URL failed validation (already
// toasted) or it changed, in which case the app reloaded against the new host.
export async function ensureServerUrl(url: string): Promise<boolean> {
	const connection = await saveServerUrlForNextBoot(url);
	if (connection.error) {
		toast.error(connection.error);
		return false;
	}
	return !connection.reload;
}
