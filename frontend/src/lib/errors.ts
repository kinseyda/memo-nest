import { TRPCClientError } from "@trpc/client";

// Shared error classification for the repository (cache fallback) and the sync
// engine (outbox replay).

// A fetch failure (offline, unreachable backend, timeout) rejects the request
// itself, so tRPC wraps it with no error shape and a transport cause; that is
// the offline signal. A server reply tRPC could not parse as a tRPC error (a
// proxy's HTML page, a plain JSON rejection) also lacks a shape but is a failed
// request, not a down link. Non-TRPCClientError values never crossed the wire.
function isTransportCause(cause: unknown): boolean {
	if (cause instanceof TypeError) return true;
	const name = (cause as { name?: unknown } | null | undefined)?.name;
	return name === "AbortError" || name === "NetworkError";
}

export function isNetworkFailure(error: unknown): boolean {
	if (error instanceof TRPCClientError) {
		// A shape means the server rendered a tRPC error, so the link is up.
		if (error.shape != null) return false;
		return isTransportCause(error.cause);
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

// The shape of one Zod issue as tRPC serializes it into an error message.
interface ValidationIssue {
	code?: string;
	message?: string;
	path?: (string | number)[];
	discriminator?: string;
}

// Reads the numbered collection in a schema path ("quickForms", 1) as the name
// a person sees in the app ("quick form 2"), so the message points at the same
// thing as the screen instead of at a JSON index.
function describePath(path: (string | number)[]): string {
	const parts: string[] = [];
	for (let index = 0; index < path.length; index += 1) {
		const segment = path[index];
		// An index is labelled by the collection name before it, and stands
		// for nothing on its own (the top-level keys have none).
		if (typeof segment === "number") continue;
		if (segment === "config") continue;
		const next = path[index + 1];
		const position = typeof next === "number" ? next + 1 : null;
		if (segment === "quickForms" || segment === "dailyForms") {
			const kind = segment === "quickForms" ? "quick form" : "daily form";
			parts.push(position === null ? kind : `${kind} ${position}`);
			if (position !== null) index += 1;
			continue;
		}
		if (segment === "groups" || segment === "fields") {
			const noun = segment === "groups" ? "group" : "field";
			parts.push(position === null ? noun : `${noun} ${position}`);
			if (position !== null) index += 1;
			continue;
		}
		if (segment === "medications") {
			parts.push(position === null ? "medication" : `medication ${position}`);
			if (position !== null) index += 1;
			continue;
		}
		parts.push(segment);
	}
	return parts.join(", ");
}

// tRPC reports a rejected request body as the JSON of its Zod issues. That is a
// payload for developers, so the first issue becomes one sentence that names
// the part of the form the server refused and why.
function validationMessage(issues: ValidationIssue[]): string | null {
	const issue = issues[0];
	// A list of plain numbers or strings is not an issue list, so the message
	// stays as the server sent it.
	if (typeof issue !== "object" || issue === null) return null;
	const where = describePath(issue.path ?? []);
	// A discriminated union reports the failing property name (here "type")
	// rather than a readable reason, so name the real problem instead.
	const problem =
		issue.code === "invalid_union" && issue.discriminator !== undefined
			? `the server does not support this ${issue.discriminator}`
			: (issue.message ?? "the value was not accepted");
	return where ? `${where}: ${problem}.` : `${problem}.`;
}

// Normalizes any thrown value to a user-facing string so message formatting
// lives in exactly one place (and future logging/telemetry have a single hook).
export function errorMessage(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	// Only a message that parses as a list of issues is rewritten; every other
	// server message is already written for a person.
	if (!message.trimStart().startsWith("[")) return message;
	try {
		const issues: unknown = JSON.parse(message);
		if (!Array.isArray(issues)) return message;
		return validationMessage(issues as ValidationIssue[]) ?? message;
	} catch {
		return message;
	}
}
