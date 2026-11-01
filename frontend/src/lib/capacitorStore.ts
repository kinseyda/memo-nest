import {
	Directory,
	Encoding,
	Filesystem,
	type FileInfo,
} from "@capacitor/filesystem";
import type {
	ApplyRemoteResult,
	FileStore,
	StoredEnvelope,
} from "@shared/fileStore";
import { configFileName, journalPathPattern } from "@shared/paths";
import { STORE_CONCURRENCY, mapWithConcurrency } from "@shared/concurrency";

// On-device mirror of backend/src/fsStore.ts. Envelopes live in the app's
// private data directory under memonest/<userId>/<journalId>/…, in the same
// logical layout as the server data dir, so the sync protocol needs no path
// translation and a folder could be dropped onto a server's data dir verbatim.
// Private storage (rather than public Documents) is deliberate: it is always
// owned by the running app, so a reinstall that changes the app's uid can never
// leave the store unreadable, and no storage permission is needed.

const BASE_DIR = "memonest";

function scopePath(userId: string, path: string): string {
	return `${BASE_DIR}/${userId}/${path}`;
}

function isMissing(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	const code = (error as Error & { code?: string }).code;
	if (code === "ENOENT") return true;
	return /does not exist/i.test(error.message);
}

// Wipes the whole on-device data directory (every user's journal envelopes),
// used by the debug-mode reset. The device store has no in-memory cache, so
// the next read simply sees an empty manifest.
export async function resetDeviceDataStore(): Promise<void> {
	try {
		await Filesystem.rmdir({
			path: BASE_DIR,
			directory: Directory.Data,
			recursive: true,
		});
	} catch (error) {
		if (!isMissing(error)) throw error;
	}
}

// Whether any journal directory exists for the user — the cheapest probe for
// "a snapshot has ever been written to this device". The sync engine uses it to
// decide whether a read can be served from the store without waiting on the
// network; one directory listing stands in for a full scan.
export async function hasDeviceData(userId: string): Promise<boolean> {
	const userPath = `${BASE_DIR}/${userId}`;
	if ((await readDirNames(BASE_DIR, "directory", userId)).length === 0) {
		return false;
	}
	return (await readDirNames(userPath, "directory")).length > 0;
}

async function readEnvelope<T>(
	userId: string,
	path: string,
): Promise<StoredEnvelope<T> | undefined> {
	try {
		const result = await Filesystem.readFile({
			path: scopePath(userId, path),
			directory: Directory.Data,
			encoding: Encoding.UTF8,
		});
		const data = result.data as string;
		const envelope = JSON.parse(data) as StoredEnvelope<T>;
		if (typeof envelope.updatedAt !== "number") {
			throw new Error(`Malformed envelope at ${path}`);
		}
		return envelope;
	} catch (error) {
		if (isMissing(error)) return undefined;
		throw error;
	}
}

// Monotonic revisions even when writes happen within the same millisecond,
// matching the server so last-write-wins behaves identically on both sides.
async function nextRevision(userId: string, path: string): Promise<number> {
	const prev = await readEnvelope(userId, path);
	return Math.max(Date.now(), (prev?.updatedAt ?? 0) + 1);
}

async function writeEnvelope(
	userId: string,
	path: string,
	envelope: StoredEnvelope,
): Promise<void> {
	if (!journalPathPattern.exec(path)) {
		throw new Error(`Refusing unsafe journal path: ${path}`);
	}
	// recursive: true creates the journal directory on first write.
	await Filesystem.writeFile({
		path: scopePath(userId, path),
		data: JSON.stringify(envelope, null, 2),
		directory: Directory.Data,
		encoding: Encoding.UTF8,
		recursive: true,
	});
}

// Directory names (or file names) under one path. A directory that vanished
// mid-scan reads as empty rather than failing the whole operation.
async function readDirNames(
	path: string,
	kind: "directory" | "file",
	suffix?: string,
): Promise<string[]> {
	try {
		const result = await Filesystem.readdir({
			path,
			directory: Directory.Data,
		});
		return result.files
			.filter(
				(f) =>
					f.type === kind && (suffix === undefined || f.name.endsWith(suffix)),
			)
			.map((f) => f.name);
	} catch (error) {
		if (isMissing(error)) return [];
		throw error;
	}
}

// The user's journal directory names. Their ids are the directory names, so
// this pair of listings is the only enumeration every read path needs. It
// reaches through the user directory rather than listing memonest/ alone,
// because the layout is memonest/<userId>/<journalId>/<file>.json.
async function listJournalIds(userId: string): Promise<string[]> {
	const userPath = `${BASE_DIR}/${userId}`;
	if ((await readDirNames(BASE_DIR, "directory", userId)).length === 0) {
		return [];
	}
	return readDirNames(userPath, "directory");
}

// Reads the given logical paths concurrently, dropping the ones that are
// unreadable: a malformed envelope or one that vanished mid-scan is simply not
// part of the result. Concurrency matters more here than on the server, since
// every one of these is a round trip across the Capacitor bridge.
async function readEnvelopes(
	userId: string,
	paths: readonly string[],
): Promise<Record<string, StoredEnvelope>> {
	const found = await mapWithConcurrency(
		paths,
		STORE_CONCURRENCY,
		async (path): Promise<[string, StoredEnvelope] | undefined> => {
			try {
				const envelope = await readEnvelope(userId, path);
				return envelope ? [path, envelope] : undefined;
			} catch {
				return undefined;
			}
		},
	);
	const envelopes: Record<string, StoredEnvelope> = {};
	for (const entry of found) {
		if (entry) envelopes[entry[0]] = entry[1];
	}
	return envelopes;
}

// Every envelope in one journal, keyed by path. Browsing a journal's day
// records reads only that journal's directory, so the cost is proportional to
// the entries shown rather than to every file the user owns.
async function readJournalEnvelopes(
	userId: string,
	journalId: string,
	options?: { cursor?: string; limit?: number },
): Promise<Record<string, StoredEnvelope>> {
	const files = await readDirNames(
		`${BASE_DIR}/${userId}/${journalId}`,
		"file",
		".json",
	);
	if (options === undefined) {
		return readEnvelopes(
			userId,
			files.map((file) => `${journalId}/${file}`),
		);
	}
	// Keyset window walking back from the newest entry: names older than the
	// cursor (all of them when no cursor), newest first, minus the config.
	// Each file is a serialised bridge round trip on device, so the waves are
	// sized by how many live records are still owed and stop the moment the
	// page is full; tombstones are read but never counted, so they can only
	// extend the scan, never shorten the page the caller receives.
	const candidates = files
		.filter((file) => file !== configFileName)
		.filter((file) => options.cursor === undefined || file < options.cursor)
		.sort()
		.reverse();
	const envelopes: Record<string, StoredEnvelope> = {};
	let live = 0;
	for (
		let next = 0;
		next < candidates.length &&
		(options.limit === undefined || live < options.limit);
	) {
		const owed =
			options.limit === undefined
				? candidates.length - next
				: options.limit - live;
		const wave = candidates.slice(next, next + Math.min(STORE_CONCURRENCY, owed));
		next += wave.length;
		const read = await readEnvelopes(
			userId,
			wave.map((file) => `${journalId}/${file}`),
		);
		for (const [path, envelope] of Object.entries(read)) {
			envelopes[path] = envelope;
			if (envelope.deleted !== true) live += 1;
		}
	}
	return envelopes;
}

// Every envelope the user has, keyed by path. `scan` and `scanJournalConfigs`
// are narrower views, but all three read each file at most once, so a caller
// never pays for two full passes over the store.
async function readAllEnvelopes(
	userId: string,
): Promise<Record<string, StoredEnvelope>> {
	const journalIds = await listJournalIds(userId);
	const fileNames = await mapWithConcurrency(
		journalIds,
		STORE_CONCURRENCY,
		async (journalId) => ({
			journalId,
			files: await readDirNames(
				`${BASE_DIR}/${userId}/${journalId}`,
				"file",
				".json",
			),
		}),
	);
	return readEnvelopes(
		userId,
		fileNames.flatMap(({ journalId, files }) =>
			files.map((file) => `${journalId}/${file}`),
		),
	);
}

// Single-user device store: every path is scoped by the userId the router runs
// under (the offline account's sub), which is exactly the scope the server and
// the sync protocol use.
export const deviceStore: FileStore = {
	get<T>(userId: string, path: string) {
		return readEnvelope<T>(userId, path);
	},

	async put(userId, path, data) {
		const updatedAt = await nextRevision(userId, path);
		await writeEnvelope(userId, path, { updatedAt, data });
		return updatedAt;
	},

	async tombstone(userId, path) {
		const updatedAt = await nextRevision(userId, path);
		await writeEnvelope(userId, path, { updatedAt, deleted: true });
		return updatedAt;
	},

	async deletePhysical(userId, path) {
		try {
			await Filesystem.deleteFile({
				path: scopePath(userId, path),
				directory: Directory.Data,
			});
		} catch {
			// Already gone; nothing to clean up.
		}
	},

	async applyRemote(userId, path, incoming): Promise<ApplyRemoteResult> {
		const current = await readEnvelope(userId, path);
		if (current !== undefined && incoming.updatedAt <= current.updatedAt) {
			return {
				applied: false,
				currentUpdatedAt: current.updatedAt,
				currentDeleted: current.deleted === true ? true : undefined,
			};
		}
		await writeEnvelope(userId, path, incoming);
		return {
			applied: true,
			currentUpdatedAt: incoming.updatedAt,
			currentDeleted: incoming.deleted === true ? true : undefined,
		};
	},

	async scan(userId) {
		const envelopes = await readAllEnvelopes(userId);
		const manifest: Record<string, { updatedAt: number; deleted?: boolean }> =
			{};
		for (const [path, envelope] of Object.entries(envelopes)) {
			manifest[path] =
				envelope.deleted === true
					? { updatedAt: envelope.updatedAt, deleted: true }
					: { updatedAt: envelope.updatedAt };
		}
		return manifest;
	},

	async scanEnvelopes(userId) {
		return readAllEnvelopes(userId);
	},

	async scanJournalEnvelopes(userId, journalId, options) {
		return readJournalEnvelopes(userId, journalId, options);
	},

	async scanJournalConfigs(userId) {
		// The config filename is fixed, so the journal ids from the directory
		// listings are enough to build the paths — no per-journal listing, and no
		// day record is ever opened.
		const journalIds = await listJournalIds(userId);
		return readEnvelopes(
			userId,
			journalIds.map((journalId) => `${journalId}/${configFileName}`),
		);
	},

	async scanJournalFileNames(userId, journalId) {
		// List files in the journal directory (names + envelope headers, no full
		// payload reads) so lookup can match IDs from filenames.
		const files = await readDirNames(
			`${BASE_DIR}/${userId}/${journalId}`,
			"file",
			".json",
		);
		const result: Record<string, { updatedAt: number; deleted?: boolean; filename: string }> = {};
		for (const file of files) {
			const path = `${journalId}/${file}`;
			// Read just the envelope header — the same content read for one file,
			// not a full payload scan.
			const envelope = await readEnvelope(userId, path);
			if (envelope) {
				result[path] = { updatedAt: envelope.updatedAt, deleted: envelope.deleted, filename: file };
			}
		}
		return result;
	},
};
