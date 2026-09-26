import { getBackendUrl, setBackendUrl } from "./auth";
import { isNative } from "./platform";
import { getServerUrlSetting, saveServerUrlSetting } from "./preferences";
import { toast } from "vue-sonner";

// On web the app always talks to the same instance that served the page, so
// the server choice is a native-only concept. Native builds let the user pick
// an external/backup instance from the login screen; the choice is persisted
// and reapplied on every boot before anything talks to a server.

const SERVER_URL_PATTERN = /^https?:\/\/[^/]+/i;

// How long the reconnect notice stays up before the page restarts. Long enough
// to read on a phone, short enough not to feel like a hang.
const RELOAD_NOTICE_MS = 1_200;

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
	// SuperTokens freezes apiDomain when the recipe initialises, so a new host
	// can only take effect from a fresh page. Announce the restart before it
	// happens: the submit ends here without an error, so without a message the
	// button just springs back and the reload looks like a dead button. The
	// short pause gives the toast a frame to paint before the page unloads.
	toast.info(`Reconnecting to ${next}…`);
	await new Promise((resolve) => setTimeout(resolve, RELOAD_NOTICE_MS));
	location.reload();
	return { reload: true };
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
