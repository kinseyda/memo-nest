import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
	ApplyRemoteResult,
	FileStore,
	ScanEntry,
	StoredEnvelope,
} from "../../shared/fileStore.js";
import { configFileName, journalPathPattern } from "../../shared/paths.js";
import {
	STORE_CONCURRENCY,
	mapWithConcurrency,
} from "../../shared/concurrency.js";

// Docker Desktop bind mounts on Windows intermittently fail a directory
// listing with EINVAL/EIO; retrying a few times usually clears it.
async function withFsRetry<T>(operation: () => Promise<T>): Promise<T> {
	const transientCodes = ["EINVAL", "EIO", "EAGAIN", "EBUSY"];
	let lastError: unknown;
	for (let attempt = 0; attempt < 3; attempt += 1) {
		try {
			return await operation();
		} catch (error) {
			lastError = error;
			const code =
				error instanceof Error && "code" in error
					? (error as NodeJS.ErrnoException).code
					: undefined;
			if (!code || !transientCodes.includes(code)) {
				throw error;
			}
			await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
		}
	}
	throw lastError;
}

function isEnoent(err: unknown): boolean {
	return (
		err instanceof Error &&
		"code" in err &&
		(err as NodeJS.ErrnoException).code === "ENOENT"
	);
}

export function dataDir(): string {
	return process.env.DATA_DIR ?? "data";
}

// Lives alongside the shared FileStore contract so nothing outside the router
// needs to care about where files actually live. Envelopes are written as JSON
// documents whose key is the logical path ({journalId}/config.json or
// {journalId}/{date}.json); the shared path pattern enforces that shape.

export function nodeFsStore(baseDir: string): FileStore {
	const userDirFor = (userId: string): string => join(baseDir, userId);

	async function ensureJournalDir(userId: string, path: string): Promise<void> {
		const match = journalPathPattern.exec(path);
		if (!match) {
			throw new Error(`Refusing unsafe journal path: ${path}`);
		}
		await withFsRetry(() =>
			mkdir(join(userDirFor(userId), match[1]), { recursive: true }),
		);
	}

	async function readEnvelope<T>(
		userId: string,
		path: string,
	): Promise<StoredEnvelope<T> | undefined> {
		try {
			const raw = await withFsRetry(() =>
				readFile(join(userDirFor(userId), path), "utf8"),
			);
			const envelope = JSON.parse(raw) as StoredEnvelope<T>;
			if (typeof envelope.updatedAt !== "number") {
				throw new Error(`Malformed envelope at ${path}`);
			}
			return envelope;
		} catch (err) {
			if (isEnoent(err)) return undefined;
			throw err;
		}
	}

	// Monotonic revisions even when writes happen within the same millisecond.
	async function nextRevision(userId: string, path: string): Promise<number> {
		const prev = await readEnvelope(userId, path);
		return Math.max(Date.now(), (prev?.updatedAt ?? 0) + 1);
	}

	async function writeEnvelope(
		userId: string,
		path: string,
		envelope: StoredEnvelope,
	): Promise<void> {
		await ensureJournalDir(userId, path);
		await withFsRetry(() =>
			writeFile(
				join(userDirFor(userId), path),
				JSON.stringify(envelope, null, 2),
			),
		);
	}

	// The user's journal directory names. Their ids are the directory names, so
	// this is the one listing that every read path shares — reading a known
	// journal's files never needs a per-journal listing of its own.
	async function listJournalIds(userId: string): Promise<string[]> {
		let userEntries;
		try {
			userEntries = await withFsRetry(() =>
				readdir(userDirFor(userId), { withFileTypes: true }),
			);
		} catch (err) {
			if (isEnoent(err)) return [];
			throw err;
		}
		return userEntries
			.filter((entry) => entry.isDirectory())
			.map((e) => e.name);
	}

	// The .json files in one journal directory. A directory that vanished
	// mid-scan reads as empty rather than failing the whole operation.
	async function listJournalFiles(
		userId: string,
		journalId: string,
	): Promise<string[]> {
		try {
			const entries = await withFsRetry(() =>
				readdir(join(userDirFor(userId), journalId), { withFileTypes: true }),
			);
			return entries
				.filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
				.map((entry) => entry.name);
		} catch {
			return [];
		}
	}

	// Reads the given logical paths concurrently, dropping the ones that are
	// unreadable: a malformed file or one that vanished mid-scan is simply not
	// part of the result.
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
				files: await listJournalFiles(userId, journalId),
			}),
		);
		return readEnvelopes(
			userId,
			fileNames.flatMap(({ journalId, files }) =>
				files.map((file) => `${journalId}/${file}`),
			),
		);
	}

	// The per-journal manifest, which `deleteJournal` needs: every path it holds,
	// tombstones included.
	async function scanAll(userId: string): Promise<Record<string, ScanEntry>> {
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
	}

	return {
		async get<T>(userId: string, path: string) {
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
			await withFsRetry(() =>
				rm(join(userDirFor(userId), path), { force: true }),
			);
		},

		async applyRemote(userId, path, incoming): Promise<ApplyRemoteResult> {
			const current = await readEnvelope(userId, path);
			if (current !== undefined && incoming.updatedAt <= current.updatedAt) {
				// Rejected by LWW; report the effective state so the caller can advance
				// its local revision instead of re-pushing the same path forever.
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
			return scanAll(userId);
		},

		async scanEnvelopes(userId) {
			return readAllEnvelopes(userId);
		},

		async scanJournalEnvelopes(userId, journalId, options) {
			const files = await listJournalFiles(userId, journalId);
			if (options === undefined) {
				return readEnvelopes(
					userId,
					files.map((file) => `${journalId}/${file}`),
				);
			}
			// Keyset window walking back from the newest entry: names older
			// than the cursor (all of them when no cursor), newest first, minus
			// the config. Reads run in waves sized by how many live records are
			// still owed, so a full batch costs exactly the files it needs;
			// tombstones are read but never counted, so they can only extend
			// the scan, never shorten the page the caller receives.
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
				const wave = candidates.slice(
					next,
					next + Math.min(STORE_CONCURRENCY, owed),
				);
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
		},

		async scanJournalConfigs(userId) {
			// The config filename is fixed, so the journal ids from the one
			// directory listing are enough to build the paths — no per-journal
			// listing, and no day record is ever opened.
			const journalIds = await listJournalIds(userId);
			return readEnvelopes(
				userId,
				journalIds.map((journalId) => `${journalId}/${configFileName}`),
			);
		},

		async scanJournalFileNames(userId, journalId) {
			// List files in the journal directory without reading their payloads.
			const files = await listJournalFiles(userId, journalId);
			const result: Record<string, { updatedAt: number; deleted?: boolean; filename: string }> = {};
			for (const file of files) {
				const path = `${journalId}/${file}`;
				// Read only the envelope header (updatedAt + deleted) to build
				// metadata for lookups by filename. Still faster than full payload.
				const raw = await withFsRetry(() =>
					readFile(join(userDirFor(userId), path), "utf8"),
				);
				const envelope = JSON.parse(raw) as { updatedAt: number; deleted?: boolean };
				result[path] = { updatedAt: envelope.updatedAt, deleted: envelope.deleted, filename: file };
			}
			return result;
		},
	};
}

export const serverFsStore = nodeFsStore(dataDir());

// Removes every file a user owns, outright (no tombstones): used when the
// account itself is deleted, so nothing converges anywhere afterwards.
export async function deleteUserDataDir(userId: string): Promise<void> {
	await withFsRetry(() =>
		rm(join(dataDir(), userId), { recursive: true, force: true }),
	);
}
