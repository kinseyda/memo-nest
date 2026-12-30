// Records journal-level changes so cached views can discard data that a write
// has made stale. The revision increments on every change; subscribers also
// learn which journal changed and whether it was deleted.

export interface JournalChange {
	journalId: string;
	deleted: boolean;
}

type JournalChangeListener = (change: JournalChange) => void;

let revision = 0;
const listeners = new Set<JournalChangeListener>();

// The current revision. A cache records this when it loads and reloads when
// the value no longer matches.
export function journalChangesRevision(): number {
	return revision;
}

// Subscribes to journal changes and returns the function that ends the
// subscription.
export function subscribeToJournalChanges(
	listener: JournalChangeListener,
): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function notify(change: JournalChange): void {
	revision += 1;
	for (const listener of [...listeners]) listener(change);
}

// A journal was created, renamed, or had its configuration saved.
export function noteJournalChanged(journalId: string): void {
	notify({ journalId, deleted: false });
}

// A journal and all of its records were deleted.
export function noteJournalDeleted(journalId: string): void {
	notify({ journalId, deleted: true });
}
