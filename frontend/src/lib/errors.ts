import { TRPCClientError } from "@trpc/client";

// Shared error classification for the repository (cache fallback) and the sync
// engine (outbox replay).

// tRPC only attaches an error shape when the server produced an error. A fetch
// failure (offline, unreachable backend, timeout) surfaces with empty shape,
// which is the signal to fall back to the local cache / keep an outbox item.
// The http client wraps every rejected fetch in a TRPCClientError, so a value
// that is not one never came from the wire: it is a local failure (the
// in-process caller throws TRPCError, the device store throws its own plugin
// errors) and must not be reported as the link being down.
export function isNetworkFailure(error: unknown): boolean {
	if (error instanceof TRPCClientError) {
		return error.shape == null || error.data == null;
	}
	return false;
}

// A request that never reached the server rejects with the platform's own
// TypeError ("Failed to fetch", "Load failed", "NetworkError when attempting to
// fetch resource."), whose text describes the browser, not the problem. Callers
// use this to phrase the failure themselves.
export function isFetchFailure(error: unknown): boolean {
	return error instanceof TypeError;
}

// Returns the tRPC error code ("NOT_FOUND", "CONFLICT", …) when the server
// rendered the error, or undefined for transport-level failures.
export function errorCode(error: unknown): string | undefined {
	if (!(error instanceof TRPCClientError)) return undefined;
	const data = error.data as { code?: string } | undefined;
	if (data?.code) return data.code;
	const shape = error.shape as { code?: string } | undefined;
	return shape?.code;
}

// Normalizes any thrown value to a user-facing string so message formatting
// lives in exactly one place (and future logging/telemetry have a single hook).
export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
