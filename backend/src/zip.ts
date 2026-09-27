import { zipSync, type Zippable } from "fflate";
import type { ExportFile } from "../../shared/export.js";

// An export archive, written once into memory and sent as the body of a
// response. fflate builds the container (local headers, central directory and
// the end-of-central-directory record) along with the CRCs, so all this has to
// decide is how each entry is laid out inside it.
//
// Entries are deflated rather than stored: a journal is JSON, which compresses
// well and is read once by a tool rather than by the app.
//
// The unix mode marks an entry a regular readable file. It is only honored
// because the same options declare a Unix host, and without it extraction
// lands on whatever default the reading tool picks.
const UNIX_FILE_MODE = 0o100644;
const UNIX_HOST = 3;
// An entry is stored when deflate would leave it no smaller — a couple of bytes
// of JSON can come back out larger than it went in. The threshold stands in for
// that comparison, which would otherwise mean deflating everything twice.
const MIN_DEFLATED_SIZE = 64;

/**
 * Packs files into a ZIP archive. Entry names are used as given, so callers are
 * responsible for the paths being relative and free of `..` segments.
 */
export function createZip(
	files: readonly ExportFile[],
	modifiedAt: Date = new Date(),
): Buffer {
	const entries: Zippable = {};

	for (const file of files) {
		const contents = Buffer.from(file.contents, "utf8");
		entries[file.path] = [
			contents,
			{
				os: UNIX_HOST,
				attrs: UNIX_FILE_MODE << 16,
				level: contents.length < MIN_DEFLATED_SIZE ? 0 : 9,
			},
		];
	}

	return Buffer.from(zipSync(entries, { mtime: modifiedAt }));
}
