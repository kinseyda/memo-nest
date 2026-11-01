// Storage contract behind the journal router. The server (node fs) and the
// on-device Capacitor backend both implement this, so the router never talks
// to a concrete filesystem: it only sees journal-relative logical paths and
// envelopes.
//
// Every stored entity is wrapped in an envelope carrying a strictly monotonic
// revision (for last-write-wins sync) and an optional tombstone flag. Deletion
// is a state change, not a file removal, so a sync diff can be derived by
// scanning envelopes without a separate manifest document.

export interface StoredEnvelope<T = unknown> {
	/** Strictly monotonic revision used for last-write-wins conflict resolution. */
	updatedAt: number;
	/** Present only on tombstones: the record was deleted at this revision. */
	deleted?: boolean;
	/** The entity payload; absent on tombstones. */
	data?: T;
}

/** A copy of an envelope coming from another location (sync push/pull). */
export type RemoteEnvelope<T = unknown> = StoredEnvelope<T>;

export interface ScanEntry {
	updatedAt: number;
	deleted?: boolean;
}

/** Result of applying a pushed envelope: whether it won by LWW, and the
 * effective server state afterwards so the client can advance its own copy and
 * stop re-pushing the same path. */
export interface ApplyRemoteResult {
	applied: boolean;
	currentUpdatedAt: number;
	currentDeleted?: boolean;
}

export interface FileStore {
	/** Reads one envelope; undefined when the path does not exist. */
	get<T = unknown>(
		userId: string,
		path: string,
	): Promise<StoredEnvelope<T> | undefined>;

	/** Writes a live envelope and bumps the revision; returns the new updatedAt. */
	put(userId: string, path: string, data: unknown): Promise<number>;

	/** Writes a tombstone envelope and bumps the revision; returns updatedAt. */
	tombstone(userId: string, path: string): Promise<number>;

	/** Removes the file outright (post-sync confirmed-delete cleanup). */
	deletePhysical(userId: string, path: string): Promise<void>;

	/**
	 * Applies an incoming pushed envelope only when its revision is strictly
	 * newer than the stored one (last-write-wins). Returns whether it applied
	 * and the effective state afterwards so the caller can converge its own
	 * copy and stop re-pushing the same path.
	 */
	applyRemote(
		userId: string,
		path: string,
		incoming: RemoteEnvelope,
	): Promise<ApplyRemoteResult>;

	/** Derived manifest: every path this user has, with its envelope header. */
	scan(userId: string): Promise<Record<string, ScanEntry>>;

	/**
	 * Every envelope this user has, keyed by path. The list and lookup
	 * procedures need each record's payload, and `scan` has already read and
	 * parsed every file to produce the manifest — so deriving the payloads from
	 * the same pass avoids reading and parsing the whole store a second time.
	 */
	scanEnvelopes(userId: string): Promise<Record<string, StoredEnvelope>>;

	/**
	 * Every envelope in one journal, keyed by path. Browsing a journal's day
	 * records only needs that journal, so it must not pay for every other
	 * journal's files the way `scanEnvelopes` would.
	 *
	 * With `options` present, the scan becomes a keyset window walking back
	 * from the newest entry: only names older than `cursor` (all of them when
	 * no cursor is given) are considered, newest first; `config.json` is
	 * excluded; and reading stops once `limit` live day records are collected
	 * (a missing `limit` reads the whole window without an early exit).
	 * Omitting options keeps the full-scan behaviour every other caller
	 * relies on.
	 */
	scanJournalEnvelopes(
		userId: string,
		journalId: string,
		options?: { cursor?: string; limit?: number },
	): Promise<Record<string, StoredEnvelope>>;

	/**
	 * Only the `{journalId}/config.json` envelopes. Listing journals is the
	 * common first read of a session and needs nothing but these, so they are
	 * read directly instead of paying for every day record in the account.
	 */
	scanJournalConfigs(userId: string): Promise<Record<string, StoredEnvelope>>;

	/**
	 * List files in one journal (names only, no full payload reads).
	 * Each entry includes the filename so IDs can be extracted from
	 * filenames ({date}_{id}.json) for lookup without parsing payloads.
	 */
	scanJournalFileNames(
		userId: string,
		journalId: string,
	): Promise<Record<string, { updatedAt: number; deleted?: boolean; filename: string }>>;
}
