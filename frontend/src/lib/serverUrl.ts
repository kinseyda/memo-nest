// Pure server-address rules shared by the reconnect flow and its tests.

const SERVER_URL_PATTERN = /^https?:\/\/[^/]+/i;

export const INVALID_SERVER_URL_ERROR =
	"Enter a valid server address, like https://journal.example.com.";
export const UNREACHABLE_SERVER_ERROR =
	"Could not reach that server. Check the address and try again.";
export const SERVER_NOT_CONNECTED_ERROR =
	"Connect to the new server address first.";

// How long the pre-switch health check waits for an answer.
const HEALTH_TIMEOUT_MS = 4_000;

export function normalizeServerUrl(url: string): string {
	return url.trim().replace(/\/+$/, "");
}

export function isValidServerUrl(url: string): boolean {
	return SERVER_URL_PATTERN.test(normalizeServerUrl(url));
}

export function serverUrlError(url: string): string | null {
	return isValidServerUrl(url) ? null : INVALID_SERVER_URL_ERROR;
}

export function isCurrentServerUrl(url: string, activeUrl: string): boolean {
	return (
		isValidServerUrl(url) &&
		normalizeServerUrl(url) === normalizeServerUrl(activeUrl)
	);
}

// Checks that the form still points at the active server before an auth call.
// Changing the address is a separate, explicit reconnect action.
export function activeServerError(
	url: string,
	activeUrl: string,
): string | null {
	const error = serverUrlError(url);
	if (error) return error;
	if (!isCurrentServerUrl(url, activeUrl)) return SERVER_NOT_CONNECTED_ERROR;
	return null;
}

// Asks the candidate server for its health endpoint. A non-success response is
// treated as unreachable so a wrong host that answers with an error page is not
// saved as the server address.
export async function isServerReachable(url: string): Promise<boolean> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
	try {
		const response = await fetch(`${normalizeServerUrl(url)}/health`, {
			signal: controller.signal,
			cache: "no-store",
		});
		return response.ok;
	} catch {
		return false;
	} finally {
		clearTimeout(timer);
	}
}
