import { getPref, removePref, setPref } from "./preferences";

// The form the user last had open. The configuration entry point reopens it,
// so returning to the configurator lands on the same form instead of the
// journal picker. The pointer is a device preference (like lastJournal) and
// never syncs, so it only ever names a form this device has already loaded.

export interface LastFormPointer {
	journalId: string;
	kind: "daily" | "quick";
	formId: string;
}

const LAST_FORM_KEY = "lastForm";

function isPointer(value: unknown): value is LastFormPointer {
	if (typeof value !== "object" || value === null) return false;
	const pointer = value as Record<string, unknown>;
	return (
		typeof pointer.journalId === "string" &&
		(pointer.kind === "daily" || pointer.kind === "quick") &&
		typeof pointer.formId === "string"
	);
}

export async function getLastForm(): Promise<LastFormPointer | null> {
	const stored = await getPref<unknown>(LAST_FORM_KEY, null);
	return isPointer(stored) ? stored : null;
}

export async function rememberLastForm(
	pointer: LastFormPointer,
): Promise<void> {
	await setPref(LAST_FORM_KEY, pointer);
}

// Callers pass the journal they just removed rather than clearing blindly, so
// deleting an unrelated journal leaves the resume target alone.
export async function forgetLastForm(journalId: string): Promise<void> {
	const current = await getLastForm();
	if (current?.journalId !== journalId) return;
	await removePref(LAST_FORM_KEY);
}
