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
import { journalPathPattern } from "@shared/paths";

// On-device mirror of backend/src/fsStore.ts. Envelopes live in the app's
// Documents directory under memonest/<userId>/<journalId>/…, in the same
// logical layout as the server data dir, so the sync protocol needs no path
// translation and a device folder could be dropped onto a server's data dir
// verbatim.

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
			directory: Directory.Documents,
			recursive: true,
		});
	} catch (error) {
		if (!isMissing(error)) throw error;
	}
}

async function readEnvelope<T>(
	userId: string,
	path: string,
): Promise<StoredEnvelope<T> | undefined> {
	try {
		const result = await Filesystem.readFile({
			path: scopePath(userId, path),
			directory: Directory.Documents,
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
		directory: Directory.Documents,
		encoding: Encoding.UTF8,
		recursive: true,
	});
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
				directory: Directory.Documents,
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
		const manifest: Record<string, { updatedAt: number; deleted?: boolean }> =
			{};
		// Layout: memonest/<userId>/<journalId>/<file>.json, mirroring the server
		// data dir, so manifest keys keep the {journalId}/config.json shape too.
		let userDirs: FileInfo[];
		try {
			const result = await Filesystem.readdir({
				path: BASE_DIR,
				directory: Directory.Documents,
			});
			userDirs = result.files.filter(
				(f) => f.type === "directory" && f.name === userId,
			);
		} catch (error) {
			if (isMissing(error)) return manifest;
			throw error;
		}
		for (const userDir of userDirs) {
			const userPath = `${BASE_DIR}/${userDir.name}`;
			let journalDirs: FileInfo[];
			try {
				const result = await Filesystem.readdir({
					path: userPath,
					directory: Directory.Documents,
				});
				journalDirs = result.files.filter((f) => f.type === "directory");
			} catch {
				// A user dir that vanished mid-scan is simply not in the manifest.
				continue;
			}
			for (const journalDir of journalDirs) {
				const journalPath = `${userPath}/${journalDir.name}`;
				let journalFiles: FileInfo[];
				try {
					const result = await Filesystem.readdir({
						path: journalPath,
						directory: Directory.Documents,
					});
					journalFiles = result.files.filter(
						(f) => f.type === "file" && f.name.endsWith(".json"),
					);
				} catch {
					// A journal dir that vanished mid-scan is simply not in the manifest.
					continue;
				}
				for (const file of journalFiles) {
					const path = `${journalDir.name}/${file.name}`;
					try {
						const envelope = await readEnvelope(userId, path);
						if (!envelope) continue;
						manifest[path] =
							envelope.deleted === true
								? { updatedAt: envelope.updatedAt, deleted: true }
								: { updatedAt: envelope.updatedAt };
					} catch {
						// A malformed envelope is not part of the syncable manifest.
						continue;
					}
				}
			}
		}
		return manifest;
	},
};
