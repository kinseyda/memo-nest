import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  ApplyRemoteResult,
  FileStore,
  StoredEnvelope,
} from "../../shared/fileStore.js";
import { journalPathPattern } from "../../shared/paths.js";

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
      await withFsRetry(() => rm(join(userDirFor(userId), path), { force: true }));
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
      const manifest: Record<string, { updatedAt: number; deleted?: boolean }> =
        {};
      let userEntries;
      try {
        userEntries = await withFsRetry(() =>
          readdir(userDirFor(userId), { withFileTypes: true }),
        );
      } catch (err) {
        if (isEnoent(err)) return manifest;
        throw err;
      }
      for (const userEntry of userEntries) {
        if (!userEntry.isDirectory()) continue;
        const journalId = userEntry.name;
        let files;
        try {
          files = await withFsRetry(() =>
            readdir(join(userDirFor(userId), journalId), { withFileTypes: true }),
          );
        } catch {
          // A journal dir that vanished mid-scan is simply not in the manifest.
          continue;
        }
        for (const file of files) {
          if (!file.isFile() || !file.name.endsWith(".json")) continue;
          const path = `${journalId}/${file.name}`;
          try {
            const envelope = await readEnvelope(userId, path);
            if (!envelope) continue;
            manifest[path] =
              envelope.deleted === true
                ? { updatedAt: envelope.updatedAt, deleted: true }
                : { updatedAt: envelope.updatedAt };
          } catch {
            // A malformed file is not part of the syncable manifest.
            continue;
          }
        }
      }
      return manifest;
    },
  };
}

export const serverFsStore = nodeFsStore(dataDir());