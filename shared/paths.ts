// Logical paths are the only thing the storage contract, the sync protocol and
// every FileStore implementation (server fs, on-device Capacitor) agree on.
// Keep them in one module so path safety is enforced in a single place.

// Grammar pieces behind the path shapes below. They live here (not in the wire
// schemas) so the storage contract and the sync schemas share one definition of
// what a valid journal path is.

/** Path-safe character class plus length bound used for journal ids. */
export const journalIdPattern = "[a-zA-Z0-9_-]{1,64}";

/** The allowed filenames under a journal: its config or a date-keyed record.
 * The date-keyed record format: {date}_{uuid}.json (where uuid matches node's
crypto.randomUUID pattern, which is [a-f0-9-]+).
 */
export const journalFileNamePattern =
	"config\\.json|\\d{4}-\\d{2}-\\d{2}_[a-f0-9-]+\\.json";

/** Matches a journal-relative logical path ({journalId}/config.json or
 * {journalId}/{date}_{id}.json) with journal ids restricted to path-safe chars.
 * Capture groups: 1 = journalId, 2 = filename. */
export const journalPathPattern = new RegExp(
	`^(${journalIdPattern})\/(${journalFileNamePattern})$`,
);

export const configFileName = "config.json";

export function configPathFor(journalId: string): string {
	return `${journalId}/${configFileName}`;
}

export function dayRecordPathFor(
	journalId: string,
	date: string,
	id: string,
): string {
	return `${journalId}/${date}_${id}.json`;
}
