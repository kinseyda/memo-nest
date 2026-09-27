import {
	exportFiles,
	type ExportFile,
	type ExportFormat,
} from "../../shared/export.js";
import type { FileStore, StoredEnvelope } from "../../shared/fileStore.js";
import { createZip } from "./zip.js";

// Everything sits under one folder in the archive, so unpacking it drops a
// single directory into wherever the user chose rather than scattering a folder
// per journal.
const ARCHIVE_ROOT = "memo-nest";

// Which files a format carries, resolved against one pass over the store: the
// archive is the whole data set, so every format reads the same envelopes and
// differs only in how it lays them out.
function filesFor(
	format: ExportFormat,
	envelopes: Record<string, StoredEnvelope>,
): ExportFile[] {
	switch (format) {
		case "json-direct":
			return exportFiles(envelopes);
		default:
			// A format reaches here only once it is in the enum without a layout
			// behind it, which is a build-time mistake rather than user input.
			throw new Error(`No archive layout for export format: ${format}`);
	}
}

/**
 * Packs everything the user has into a zip archive. Built from the FileStore
 * contract rather than from the server's data directory, so the same export
 * describes any store's contents.
 */
export async function buildExportArchive(
	storage: FileStore,
	userId: string,
	format: ExportFormat,
	modifiedAt: Date = new Date(),
): Promise<Buffer> {
	const files = filesFor(format, await storage.scanEnvelopes(userId));
	return createZip(
		files.map((file) => ({
			path: `${ARCHIVE_ROOT}/${file.path}`,
			contents: file.contents,
		})),
		modifiedAt,
	);
}
