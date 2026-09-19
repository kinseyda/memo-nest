// Logical paths are the only thing the storage contract, the sync protocol and
// every FileStore implementation (server fs, on-device Capacitor) agree on.
// Keep them in one module so path safety is enforced in a single place.

/** Matches a journal-relative logical path ({journalId}/config.json or
 * {journalId}/{date}.json) with journal ids restricted to path-safe chars.
 * Capture groups: 1 = journalId, 2 = filename. */
export const journalPathPattern =
  /^([a-zA-Z0-9_-]{1,64})\/(config\.json|\d{4}-\d{2}-\d{2}\.json)$/;

export const configFileName = "config.json";

export function configPathFor(journalId: string): string {
  return `${journalId}/${configFileName}`;
}

export function dayRecordPathFor(journalId: string, date: string): string {
  return `${journalId}/${date}.json`;
}