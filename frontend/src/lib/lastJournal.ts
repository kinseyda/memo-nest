import { getPref, removePref, setPref } from "./preferences";

// The journal the user last had open. A cold start, a sign-in and the journal
// nav item all land on the journals list, which resumes into it. The pointer is
// a device preference (like the theme) and never syncs, so it only ever names a
// journal this device has already loaded.

const LAST_JOURNAL_KEY = "lastJournalId";

export async function getLastJournalId(): Promise<string | null> {
	return getPref<string | null>(LAST_JOURNAL_KEY, null);
}

export async function rememberLastJournal(journalId: string): Promise<void> {
	await setPref(LAST_JOURNAL_KEY, journalId);
}

// Callers pass the journal they just removed rather than clearing blindly, so
// deleting an unrelated journal leaves the resume target alone.
export async function forgetLastJournal(journalId: string): Promise<void> {
	if ((await getLastJournalId()) !== journalId) return;
	await removePref(LAST_JOURNAL_KEY);
}
