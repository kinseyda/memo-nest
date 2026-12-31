import { z } from "zod";
import type { StoredEnvelope } from "./fileStore.js";
import { configFileName } from "./paths.js";

// The file formats an export can be written in. The client offers these by id,
// so the wire value is the contract; a format that transforms the records on
// the way out (CSV, a spreadsheet) joins this list when it exists.
export const exportFormatSchema = z.enum(["json-direct"]);

export type ExportFormat = z.infer<typeof exportFormatSchema>;

// Which part of the account an export carries. "full" is the whole data set;
// "metadata" keeps only the journal and form configurations, without any day
// records. Defaulting to "full" keeps requests that omit the scope complete.
export const exportScopeSchema = z.enum(["full", "metadata"]).default("full");

export type ExportScope = z.infer<typeof exportScopeSchema>;

/** One file in an export archive, named by its journal-relative logical path. */
export interface ExportFile {
	path: string;
	contents: string;
}

/**
 * The archive's download name. Stamped in UTC so a client that has to name the
 * file itself and the server that labels the response agree on it.
 */
export function exportArchiveName(
	at: Date = new Date(),
	scope: ExportScope = "full",
): string {
	const date = at.toISOString().slice(0, 10);
	return scope === "metadata"
		? `memo-nest-metadata-${date}.zip`
		: `memo-nest-export-${date}.zip`;
}

// The files a direct export carries: every live envelope's payload, written back
// out at the logical path it is stored under, so an archive is laid out like
// the data directory it came from and can be diffed against one.
//
// Tombstones are skipped. A tombstone is the record of a deletion, not data the
// user wrote, and an export is a copy of what they have rather than of the
// sync bookkeeping that got them there.
//
// A metadata export keeps only the journal configuration files, which carry
// every journal and form definition; day records are left out in full.
export function exportFiles(
	envelopes: Record<string, StoredEnvelope>,
	scope: ExportScope = "full",
): ExportFile[] {
	return Object.entries(envelopes)
		.filter(([, envelope]) => envelope.deleted !== true)
		.filter(([path]) => scope === "full" || path.endsWith(`/${configFileName}`))
		.map(([path, envelope]) => ({
			path,
			// The same serialization the stores write, so an exported file and
			// the stored one are byte-identical.
			contents: JSON.stringify(envelope.data, null, 2),
		}))
		.sort((a, b) => a.path.localeCompare(b.path));
}
