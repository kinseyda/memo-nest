import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAppRouter } from "../../shared/router.js";
import { nodeFsStore } from "../src/fsStore.js";
import type { FieldSubmission } from "../../shared/types.js";

// Two independent FileStore instances share no disk, simulating a server and an
// offline-capable device. The device calls the *server's* sync procedures (the
// network hop is just a local caller), feeding it manifests derived from its
// own store, and applies pulled items via the server's push-shaped protocol
// replayed against its own store.
let serverDir: string | undefined;
let deviceDir: string | undefined;

afterEach(async () => {
	if (serverDir) {
		await rm(serverDir, { recursive: true, force: true });
		serverDir = undefined;
	}
	if (deviceDir) {
		await rm(deviceDir, { recursive: true, force: true });
		deviceDir = undefined;
	}
});

const demoUser = { sub: "user-123", username: "demo" };

const makeCallers = async () => {
	serverDir = await mkdtemp(join(tmpdir(), "memonest-server-"));
	deviceDir = await mkdtemp(join(tmpdir(), "memonest-device-"));
	const server = createAppRouter({
		storage: nodeFsStore(serverDir),
	}).createCaller({
		user: demoUser,
	});
	const device = createAppRouter({
		storage: nodeFsStore(deviceDir),
	}).createCaller({
		user: demoUser,
	});
	return { server, device };
};

const journalId = "journal-1";
// Day record ids are UUIDs embedded in their filenames.
const recordId = "00000000-0000-4000-8000-000000000001";

const journalConfigFixture = (name = "Travel Diary") => ({
	id: "config-1",
	name,
	dailyForms: [{ id: "daily-form-config", name: "Daily", groups: [] }],
	quickForms: [{ id: "quick-form-config", name: "Quick", groups: [] }],
});

const dayRecordFixture = (date: string) => ({
	id: recordId,
	date,
	dailyFormEntries: [
		{
			id: "daily-1",
			formId: "daily-form",
			formConfiguration: { id: "daily-form", name: "Daily", groups: [] },
			submissions: [fieldSubmissionFixture("v1", "mood", "great")],
		},
	],
	quickFormEntries: [
		{
			id: "quick-1",
			formId: "quick-form",
			formConfiguration: { id: "quick-form", name: "Quick", groups: [] },
			time: "12:34:56",
			submissions: [fieldSubmissionFixture("v2", "tired", "false")],
		},
	],
});

const fieldSubmissionFixture = (
	id: string,
	fieldId: string,
	value: string,
): FieldSubmission => ({
	id,
	fieldId,
	value,
});

const configPath = `${journalId}/config.json`;
const recordPath = `${journalId}/2026-09-01_${recordId}.json`;

describe("sync procedures", () => {
	it("mirrors everything to an empty device on first pull", async () => {
		const { server, device } = await makeCallers();
		await server.storeJournalConfig({
			journalId,
			config: journalConfigFixture(),
		});
		await server.storeDayRecord({
			journalId,
			dayRecord: dayRecordFixture("2026-09-01"),
		});

		const { items } = await server.sync.pull({ remoteManifest: {} });

		expect(items.map((it) => it.path).sort()).toEqual(
			[configPath, recordPath].sort(),
		);
		const config = items.find((it) => it.path === configPath);
		const record = items.find((it) => it.path === recordPath);
		expect(config).toMatchObject({ updatedAt: expect.any(Number) });
		expect(config?.deleted).toBeUndefined();
		expect(config?.data).toEqual(journalConfigFixture());
		expect(record?.data).toEqual(dayRecordFixture("2026-09-01"));

		// The device converges by applying every pulled envelope locally.
		const push = await device.sync.push({ items });
		expect(push.results.length).toBe(2);
		expect(push.results.every((r) => r.applied)).toBe(true);
		await expect(device.listJournals()).resolves.toEqual([
			{ id: "config-1", name: "Travel Diary" },
		]);
		await expect(
			device.getDayRecord({ journalId, date: "2026-09-01" }),
		).resolves.toEqual(dayRecordFixture("2026-09-01"));
	});

	it("manifest exposes every path with its envelope header", async () => {
		const { server } = await makeCallers();
		await server.storeJournalConfig({
			journalId,
			config: journalConfigFixture(),
		});

		const manifest = await server.sync.manifest();

		expect(manifest[configPath]).toEqual({ updatedAt: expect.any(Number) });
		expect(Object.keys(manifest)).toHaveLength(1);
	});

	it("rejects unauthenticated pull and push", async () => {
		serverDir = await mkdtemp(join(tmpdir(), "memonest-server-"));
		const caller = createAppRouter({
			storage: nodeFsStore(serverDir),
		}).createCaller({ user: null });

		await expect(
			caller.sync.pull({ remoteManifest: {} }),
		).rejects.toMatchObject({
			code: "UNAUTHORIZED",
		});
		await expect(
			caller.sync.push({ items: [{ path: configPath, updatedAt: 1 }] }),
		).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	});

	it("is a no-op when the device is already up to date", async () => {
		const { server } = await makeCallers();
		await server.storeJournalConfig({
			journalId,
			config: journalConfigFixture(),
		});

		const own = await server.sync.manifest();
		const { items } = await server.sync.pull({ remoteManifest: own });

		expect(items).toEqual([]);
	});

	it("never hands tombstones to a device that has no record of the path", async () => {
		const { server } = await makeCallers();
		await server.storeJournalConfig({
			journalId,
			config: journalConfigFixture(),
		});
		await server.deleteJournal({ journalId });

		const { items } = await server.sync.pull({ remoteManifest: {} });

		expect(items).toEqual([]);
	});

	it("converges a device that has an older copy of a deleted journal", async () => {
		const { server } = await makeCallers();
		await server.storeJournalConfig({
			journalId,
			config: journalConfigFixture(),
		});
		await server.deleteJournal({ journalId });

		// The device learned the journal back when it was alive. The server's
		// tombstone is newer, so it must be delivered despite the delete.
		const { items } = await server.sync.pull({
			remoteManifest: { [configPath]: { updatedAt: 1 } },
		});

		expect(items).toHaveLength(1);
		expect(items[0].path).toBe(configPath);
		expect(items[0].deleted).toBe(true);
		expect(items[0].data).toBeUndefined();
	});

	it("skips phantom deletes from a push for a journal the server never saw", async () => {
		const { server } = await makeCallers();

		const { results } = await server.sync.push({
			items: [{ path: recordPath, updatedAt: 500, deleted: true }],
		});

		expect(results).toEqual([
			{ path: recordPath, applied: false, reason: "journalMissing" },
		]);
		await expect(
			server.getDayRecord({ journalId, date: "2026-09-01" }),
		).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
	});

	it("applies a pushed tombstone for a known journal", async () => {
		const { server } = await makeCallers();
		await server.storeJournalConfig({
			journalId,
			config: journalConfigFixture(),
		});
		await server.storeDayRecord({
			journalId,
			dayRecord: dayRecordFixture("2026-09-01"),
		});
		const current = (await server.sync.manifest())[recordPath]!.updatedAt;

		const { results } = await server.sync.push({
			items: [{ path: recordPath, updatedAt: current + 1, deleted: true }],
		});

		expect(results[0]).toMatchObject({ applied: true, currentDeleted: true });
		await expect(
			server.getDayRecord({ journalId, date: "2026-09-01" }),
		).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
	});

	it("pushing journal config plus day records together applies both", async () => {
		const { server } = await makeCallers();
		// A device created a new journal offline and syncs it the first time.
		const { results } = await server.sync.push({
			items: [
				{
					path: recordPath,
					updatedAt: 102,
					data: dayRecordFixture("2026-09-01"),
				},
				{ path: configPath, updatedAt: 101, data: journalConfigFixture() },
			],
		});

		expect(results.map((r) => r.applied)).toEqual([true, true]);
		await expect(server.listJournals()).resolves.toEqual([
			{ id: "config-1", name: "Travel Diary" },
		]);
		await expect(
			server.getDayRecord({ journalId, date: "2026-09-01" }),
		).resolves.toEqual(dayRecordFixture("2026-09-01"));
	});

	it("rejects a stale live push by LWW without overwriting newer data", async () => {
		const { server } = await makeCallers();
		await server.storeJournalConfig({
			journalId,
			config: journalConfigFixture(),
		});
		await server.storeDayRecord({
			journalId,
			dayRecord: dayRecordFixture("2026-09-01"),
		});
		const serverState = await server.sync.manifest();
		const current = serverState[recordPath]!.updatedAt;

		// The device fabricated an older revision while offline.
		const { results } = await server.sync.push({
			items: [
				{
					path: recordPath,
					updatedAt: current - 1,
					data: dayRecordFixture("2026-09-02"),
				},
			],
		});

		expect(results[0]).toMatchObject({
			applied: false,
			currentUpdatedAt: current,
			currentDeleted: undefined,
		});
		await expect(
			server.getDayRecord({ journalId, date: "2026-09-01" }),
		).resolves.toEqual(dayRecordFixture("2026-09-01"));
		// With its manifest still stale, the next pull hands over the newer copy.
		const { items } = await server.sync.pull({
			remoteManifest: {
				...serverState,
				[recordPath]: { updatedAt: current - 1 },
			},
		});
		expect(items).toHaveLength(1);
		expect(items[0].data).toEqual(dayRecordFixture("2026-09-01"));
	});

	it("a newer live edit resurrects a tombstoned record", async () => {
		const { server } = await makeCallers();
		await server.storeJournalConfig({
			journalId,
			config: journalConfigFixture(),
		});
		await server.storeDayRecord({
			journalId,
			dayRecord: dayRecordFixture("2026-09-01"),
		});
		await server.deleteDayRecord({ dayRecordId: recordId });
		const current = (await server.sync.manifest())[recordPath]!.updatedAt;

		const { results } = await server.sync.push({
			items: [
				{
					path: recordPath,
					updatedAt: current + 1,
					data: dayRecordFixture("2026-09-01"),
				},
			],
		});

		expect(results[0]).toMatchObject({
			applied: true,
			currentDeleted: undefined,
		});
		await expect(
			server.getDayRecord({ journalId, date: "2026-09-01" }),
		).resolves.toEqual(dayRecordFixture("2026-09-01"));
	});

	it("rejects a malformed live payload without writing anything", async () => {
		const { server } = await makeCallers();
		const badConfig = { ...journalConfigFixture(), name: "" };

		await expect(
			server.sync.push({
				items: [{ path: configPath, updatedAt: 10, data: badConfig }],
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });

		await expect(server.sync.manifest()).resolves.toEqual({});
	});

	it("rejects a path that escapes the store root", async () => {
		const { server } = await makeCallers();

		await expect(
			server.sync.push({
				items: [
					{
						path: "../evil/config.json",
						updatedAt: 10,
						data: journalConfigFixture(),
					},
				],
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(server.sync.manifest()).resolves.toEqual({});
	});
});
