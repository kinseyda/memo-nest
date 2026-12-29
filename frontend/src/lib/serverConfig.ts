import { getBackendUrl, setBackendUrl } from "./auth";
import { isNative } from "./platform";
import {
	getPref,
	getServerUrlSetting,
	removePref,
	saveServerUrlSetting,
	setPref,
} from "./preferences";
import {
	activeServerError as activeServerErrorFor,
	isCurrentServerUrl as isCurrentFor,
	isServerReachable,
	normalizeServerUrl,
	serverUrlError,
	UNREACHABLE_SERVER_ERROR,
} from "./serverUrl";
import { toast } from "vue-sonner";

// On web the app always talks to the same instance that served the page, so
// the server choice is a native-only concept. Native builds let the user pick
// an external/backup instance; the choice is persisted and reapplied on every
// boot before anything talks to a server.

export {
	INVALID_SERVER_URL_ERROR,
	SERVER_NOT_CONNECTED_ERROR,
	UNREACHABLE_SERVER_ERROR,
	normalizeServerUrl,
	serverUrlError,
} from "./serverUrl";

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

export function isCurrentServerUrl(url: string): boolean {
	return isCurrentFor(url, getBackendUrl());
}

export function activeServerError(url: string): string | null {
	return activeServerErrorFor(url, getBackendUrl());
}

// Applies the saved server before SuperTokens initialises so auth and the
// tRPC API agree on one host for the whole session.
export async function applySavedServerUrl(): Promise<void> {
	if (!isNative()) return;
	const saved = await getServerUrlSetting();
	if (saved) setBackendUrl(normalizeServerUrl(saved));
}

export type ReconnectResult =
	| { status: "unchanged" }
	| { status: "invalid"; error: string }
	| { status: "unreachable"; error: string }
	| { status: "restarting" };

// Validates and tests a new server address, saves it for the next boot, and
// restarts the app against it. SuperTokens and the tRPC client fix their host
// at startup, so the new address starts a fresh page.
export async function reconnectToServer(url: string): Promise<ReconnectResult> {
	if (!isNative()) return { status: "unchanged" };
	const next = normalizeServerUrl(url);
	if (next === normalizeServerUrl(getBackendUrl())) {
		return { status: "unchanged" };
	}
	const error = serverUrlError(next);
	if (error) return { status: "invalid", error };
	if (!(await isServerReachable(next))) {
		return { status: "unreachable", error: UNREACHABLE_SERVER_ERROR };
	}
	await saveServerUrlSetting(next);
	await setPref(SERVER_CHANGED_KEY, next).catch(() => {});
	// Announce the restart before it happens: without a message the reload looks
	// like a dead button. The short pause gives the toast a frame to paint before
	// the page unloads.
	toast.info(`Connecting to ${next}. Sign in again when the app reopens.`);
	await new Promise((resolve) => setTimeout(resolve, RELOAD_NOTICE_MS));
	try {
		location.reload();
	} catch {
		toast.error(`Could not restart. Reopen the app, then sign in to ${next}.`);
		return { status: "restarting" };
	}
	// A reload unloads the page and kills its timers, so this only fires when
	// the call was swallowed: without it the button re-enables with no failure
	// message, which is indistinguishable from a silent failure.
	setTimeout(() => {
		toast.error(`The app did not restart. Reopen it, then sign in to ${next}.`);
	}, RELOAD_WATCHDOG_MS);
	return { status: "restarting" };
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
