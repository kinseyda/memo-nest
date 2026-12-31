import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { configPathFor, dayRecordPathFor } from "../../shared/paths.js";
import { exportArchiveName, exportFiles } from "../../shared/export.js";
import { createZip } from "../src/zip.js";
import { buildExportArchive } from "../src/export.js";
import { nodeFsStore } from "../src/fsStore.js";
import type { ExportFile } from "../../shared/export.js";
import type { StoredEnvelope } from "../../shared/fileStore.js";

// The route reads the store the app module created, which resolves its root
// from DATA_DIR at import time — so the path has to be in place before the
// imports below run. tmpdir() is not reachable from here (it is an import), so
// the same three variables it consults are read directly.
const { dataDir } = vi.hoisted(() => {
	const root =
		process.env.TMPDIR ?? process.env.TEMP ?? process.env.TMP ?? "/tmp";
	const dir = `${root}/memonest-export-route-test`;
	process.env.DATA_DIR = dir;
	return { dataDir: dir };
});

vi.mock("../src/auth.js", () => ({
	initAuth: () => {},
	authMiddleware: () => (_req: any, _res: any, next: any) => next(),
	authErrorHandler: () => (_err: any, _req: any, _res: any, next: any) =>
		next(),
	resolveSession: vi.fn(),
	findUserIdByUsername: vi.fn(),
	seedDemoUser: vi.fn(),
}));

vi.mock("supertokens-node/recipe/session", () => ({
	default: { getSession: vi.fn() },
}));

const Session = (await import("supertokens-node/recipe/session")).default;
const getSession = vi.mocked(Session.getSession);

let tempDir: string | undefined;

afterEach(async () => {
	if (tempDir) {
		await rm(tempDir, { recursive: true, force: true });
		tempDir = undefined;
	}
});

const userId = "user-1";

const journalConfig = (id: string, name: string) => ({
	id,
	name,
	dailyForms: [{ id: "daily", name: "Daily", groups: [] }],
	quickForms: [{ id: "quick", name: "Quick", groups: [] }],
});

const dayRecord = (id: string, date: string) => ({
	id,
	date,
	dailyFormEntries: [],
	quickFormEntries: [],
});

// Day record filenames embed the record's UUID; a fixed one keeps the expected
// archive paths deterministic.
const exportRecordId = "00000000-0000-4000-8000-000000000001";
const exportRecordPath = (date: string) =>
	dayRecordPathFor("journal-1", date, exportRecordId);

async function makeStore() {
	tempDir = await mkdtemp(join(tmpdir(), "memonest-export-"));
	return nodeFsStore(tempDir);
}

// Bit-at-a-time CRC-32, written against the spec rather than reusing an
// implementation's table, so the checksums in a built archive are verified
// against the algorithm instead of against a copy of the code under test.
function crc32(contents: string): number {
	let crc = 0xffffffff;
	for (const byte of Buffer.from(contents, "utf8")) {
		crc ^= byte;
		for (let bit = 0; bit < 8; bit += 1) {
			crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
		}
	}
	return (crc ^ 0xffffffff) >>> 0;
}

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL = 0x06054b50;

// Walks an archive the way a reader does: the end-of-central-directory record
// says where the directory is, the directory describes every entry, and each
// entry's local header says where its bytes start.
function readZip(archive: Buffer): ExportFile[] {
	const end = archive.length - 22;
	expect(archive.readUInt32LE(end)).toBe(END_OF_CENTRAL);
	const count = archive.readUInt16LE(end + 10);
	let cursor = archive.readUInt32LE(end + 16);
	const files: ExportFile[] = [];

	for (let index = 0; index < count; index += 1) {
		expect(archive.readUInt32LE(cursor)).toBe(CENTRAL_HEADER);
		const method = archive.readUInt16LE(cursor + 10);
		const checksum = archive.readUInt32LE(cursor + 16);
		const compressedSize = archive.readUInt32LE(cursor + 20);
		const size = archive.readUInt32LE(cursor + 24);
		const nameLength = archive.readUInt16LE(cursor + 28);
		const extraLength = archive.readUInt16LE(cursor + 30);
		const commentLength = archive.readUInt16LE(cursor + 32);
		const localOffset = archive.readUInt32LE(cursor + 42);
		const path = archive.toString(
			"utf8",
			cursor + 46,
			cursor + 46 + nameLength,
		);
		cursor += 46 + nameLength + extraLength + commentLength;

		expect(archive.readUInt32LE(localOffset)).toBe(LOCAL_HEADER);
		const localNameLength = archive.readUInt16LE(localOffset + 26);
		const localExtraLength = archive.readUInt16LE(localOffset + 28);
		const start = localOffset + 30 + localNameLength + localExtraLength;
		const payload = archive.subarray(start, start + compressedSize);
		const contents =
			method === 8
				? inflateRawSync(payload).toString("utf8")
				: payload.toString("utf8");

		expect(Buffer.byteLength(contents, "utf8")).toBe(size);
		expect(crc32(contents)).toBe(checksum);
		files.push({ path, contents });
	}

	return files;
}

describe("createZip", () => {
	it("writes an archive a reader can walk back to the original files", () => {
		const files: ExportFile[] = [
			{ path: "memo-nest/journal-1/config.json", contents: '{"name":"One"}' },
			{
				path: "memo-nest/journal-1/2026-09-01.json",
				contents: JSON.stringify({ note: "x".repeat(500) }, null, 2),
			},
		];

		expect(readZip(createZip(files))).toEqual(files);
	});

	it("compresses a repetitive payload", () => {
		const contents = JSON.stringify({ note: "x".repeat(5000) }, null, 2);
		const archive = createZip([{ path: "memo-nest/big.json", contents }]);

		expect(archive.byteLength).toBeLessThan(contents.length);
		expect(readZip(archive)).toEqual([
			{ path: "memo-nest/big.json", contents },
		]);
	});

	// A handful of bytes cannot shrink, so entries that small are stored rather
	// than deflated back to something larger than their source.
	it("stores a tiny entry uncompressed", () => {
		const files = [{ path: "memo-nest/tiny.json", contents: "{}" }];

		expect(readZip(createZip(files))).toEqual(files);
	});

	it("produces a valid empty archive", () => {
		expect(readZip(createZip([]))).toEqual([]);
	});

	it("keeps multi-byte content intact", () => {
		const files = [
			{ path: "memo-nest/unicode.json", contents: '{"note":"café ☕"}' },
		];

		expect(readZip(createZip(files))).toEqual(files);
	});
});

describe("buildExportArchive", () => {
	it("carries every live record under one archive folder", async () => {
		const store = await makeStore();
		await store.put(
			userId,
			configPathFor("journal-1"),
			journalConfig("c1", "One"),
		);
		await store.put(
			userId,
			exportRecordPath("2026-09-01"),
			dayRecord("r1", "2026-09-01"),
		);
		await store.put(
			userId,
			configPathFor("journal-2"),
			journalConfig("c2", "Two"),
		);

		const files = readZip(
			await buildExportArchive(store, userId, "json-direct"),
		);

		expect(files.map((file) => file.path)).toEqual([
			`memo-nest/journal-1/2026-09-01_${exportRecordId}.json`,
			"memo-nest/journal-1/config.json",
			"memo-nest/journal-2/config.json",
		]);
	});

	// The envelope wrapper is sync bookkeeping; an export is the data itself, in
	// the same shape the app reads back.
	it("unwraps envelopes to their payloads", async () => {
		const store = await makeStore();
		const config = journalConfig("c1", "One");
		await store.put(userId, configPathFor("journal-1"), config);

		const [file] = readZip(
			await buildExportArchive(store, userId, "json-direct"),
		);

		expect(JSON.parse(file.contents)).toEqual(config);
		expect(file.contents).not.toContain("updatedAt");
	});

	// A tombstone is the record of a deletion, so the deleted record is not part
	// of what the user has.
	it("leaves out tombstoned records", async () => {
		const store = await makeStore();
		await store.put(
			userId,
			exportRecordPath("2026-09-01"),
			dayRecord("r1", "2026-09-01"),
		);
		await store.tombstone(userId, exportRecordPath("2026-09-02"));

		const files = readZip(
			await buildExportArchive(store, userId, "json-direct"),
		);

		expect(files.map((file) => file.path)).toEqual([
			`memo-nest/journal-1/2026-09-01_${exportRecordId}.json`,
		]);
	});

	it("exports an empty archive for an account with no data", async () => {
		const store = await makeStore();

		expect(
			readZip(await buildExportArchive(store, userId, "json-direct")),
		).toEqual([]);
	});

	// The metadata subset carries journal and form configurations, which live in
	// each journal's config file, and never any day records.
	it("keeps only configuration files for a metadata export", async () => {
		const store = await makeStore();
		const config = journalConfig("c1", "One");
		await store.put(userId, configPathFor("journal-1"), config);
		await store.put(
			userId,
			exportRecordPath("2026-09-01"),
			dayRecord("r1", "2026-09-01"),
		);
		await store.put(
			userId,
			configPathFor("journal-2"),
			journalConfig("c2", "Two"),
		);

		const files = readZip(
			await buildExportArchive(store, userId, "json-direct", "metadata"),
		);

		expect(files.map((file) => file.path)).toEqual([
			"memo-nest/journal-1/config.json",
			"memo-nest/journal-2/config.json",
		]);
		expect(JSON.parse(files[0].contents)).toEqual(config);
	});

	it("leaves out tombstoned configuration files in a metadata export", async () => {
		const store = await makeStore();
		await store.put(
			userId,
			configPathFor("journal-1"),
			journalConfig("c1", "One"),
		);
		await store.tombstone(userId, configPathFor("journal-2"));

		const files = readZip(
			await buildExportArchive(store, userId, "json-direct", "metadata"),
		);

		expect(files.map((file) => file.path)).toEqual([
			"memo-nest/journal-1/config.json",
		]);
	});
});

describe("exportFiles", () => {
	it("keeps only configuration files in a metadata export", () => {
		const config = journalConfig("c1", "One");
		const envelopes: Record<string, StoredEnvelope> = {
			"memo-nest/journal-1/config.json": { updatedAt: 1, data: config },
			"memo-nest/journal-1/2026-09-01_record.json": {
				updatedAt: 2,
				data: dayRecord("r1", "2026-09-01"),
			},
			"memo-nest/journal-2/config.json": { updatedAt: 3, deleted: true },
		};

		expect(exportFiles(envelopes, "metadata")).toEqual([
			{
				path: "memo-nest/journal-1/config.json",
				contents: JSON.stringify(config, null, 2),
			},
		]);
		expect(exportFiles(envelopes).map((file) => file.path)).toEqual([
			"memo-nest/journal-1/2026-09-01_record.json",
			"memo-nest/journal-1/config.json",
		]);
	});
});

describe("GET /export", () => {
	let closeServer: () => Promise<void>;
	let baseUrl: string;

	beforeAll(async () => {
		await mkdir(dataDir, { recursive: true });
		const { createApp } = await import("../src/app.js");
		const server = createApp().listen(0, "127.0.0.1");
		await new Promise<void>((resolve) => server.once("listening", resolve));
		const address = server.address();
		if (address === null || typeof address === "string") {
			throw new Error("Failed to bind test server");
		}
		baseUrl = `http://127.0.0.1:${address.port}`;
		closeServer = () => new Promise((resolve) => server.close(() => resolve()));
	});

	afterAll(async () => {
		await closeServer();
		await rm(dataDir, { recursive: true, force: true });
	});

	const seed = async () => {
		const store = nodeFsStore(dataDir);
		await store.put(
			userId,
			configPathFor("journal-1"),
			journalConfig("c1", "One"),
		);
	};

	const signIn = () => {
		getSession.mockResolvedValue({
			getUserId: () => userId,
		} as unknown as Awaited<ReturnType<typeof getSession>>);
	};

	it("rejects an unauthenticated request", async () => {
		getSession.mockRejectedValue(new Error("no session"));

		const res = await fetch(`${baseUrl}/export?format=json-direct`);

		expect(res.status).toBe(401);
		await expect(res.json()).resolves.toEqual({
			error: "Authentication required",
		});
	});

	it("rejects an unknown format", async () => {
		signIn();

		const res = await fetch(`${baseUrl}/export?format=csv`);

		expect(res.status).toBe(400);
		await expect(res.json()).resolves.toEqual({
			error: "Unsupported export format.",
		});
	});

	it("rejects an unknown scope", async () => {
		signIn();

		const res = await fetch(
			`${baseUrl}/export?format=json-direct&scope=entries`,
		);

		expect(res.status).toBe(400);
		await expect(res.json()).resolves.toEqual({
			error: "Unsupported export scope.",
		});
	});

	it("sends the caller's data as a zip attachment", async () => {
		signIn();
		await seed();

		const res = await fetch(`${baseUrl}/export?format=json-direct`);

		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toBe("application/zip");
		expect(res.headers.get("content-disposition")).toBe(
			`attachment; filename="${exportArchiveName()}"`,
		);
		const files = readZip(Buffer.from(await res.arrayBuffer()));
		expect(files.map((file) => file.path)).toEqual([
			"memo-nest/journal-1/config.json",
		]);
	});

	it("sends metadata-only exports without day records", async () => {
		signIn();
		await seed();
		await nodeFsStore(dataDir).put(
			userId,
			exportRecordPath("2026-09-01"),
			dayRecord("r1", "2026-09-01"),
		);

		const res = await fetch(
			`${baseUrl}/export?format=json-direct&scope=metadata`,
		);

		expect(res.status).toBe(200);
		expect(res.headers.get("content-disposition")).toBe(
			`attachment; filename="${exportArchiveName(new Date(), "metadata")}"`,
		);
		const files = readZip(Buffer.from(await res.arrayBuffer()));
		expect(files.map((file) => file.path)).toEqual([
			"memo-nest/journal-1/config.json",
		]);
	});

	// The archive is the account's, so a second user's files must not ride along.
	it("scopes the archive to the session's user", async () => {
		signIn();
		await seed();
		await nodeFsStore(dataDir).put(
			"other-user",
			configPathFor("journal-9"),
			journalConfig("c9", "Not yours"),
		);

		const res = await fetch(`${baseUrl}/export?format=json-direct`);
		const files = readZip(Buffer.from(await res.arrayBuffer()));

		expect(files.map((file) => file.path)).not.toContain(
			"memo-nest/journal-9/config.json",
		);
	});
});
