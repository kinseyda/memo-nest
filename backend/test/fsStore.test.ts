import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nodeFsStore } from "../src/fsStore.js";
import { configFileName, dayRecordPathFor } from "../../shared/paths.js";

let tempDir: string | undefined;

afterEach(async () => {
	if (tempDir) {
		await rm(tempDir, { recursive: true, force: true });
		tempDir = undefined;
	}
});

const userId = "user-1";

const makeStore = async () => {
	tempDir = await mkdtemp(join(tmpdir(), "memonest-store-"));
	return nodeFsStore(tempDir);
};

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

// Day record ids are UUIDs embedded in their filenames; fixed values keep the
// expected paths deterministic and readable.
const idFor = (date: string) =>
	`00000000-0000-4000-8000-${date.replace(/-/g, "")}`;
const recordPathFor = (journalId: string, date: string) =>
	dayRecordPathFor(journalId, date, idFor(date));
const recordFile = (date: string) => `${date}_${idFor(date)}.json`;

describe("nodeFsStore scans", () => {
	// The journals screens list configurations, and listing them must not depend
	// on how many day records the account holds — so the narrow scan is the one
	// that matters most, and it has to stay narrow.
	it("scanJournalConfigs returns only config files, never day records", async () => {
		const store = await makeStore();
		await store.put(
			userId,
			"journal-1/config.json",
			journalConfig("c1", "One"),
		);
		await store.put(
			userId,
			"journal-2/config.json",
			journalConfig("c2", "Two"),
		);
		await store.put(
			userId,
			recordPathFor("journal-1", "2026-09-01"),
			dayRecord("r1", "2026-09-01"),
		);
		await store.put(
			userId,
			recordPathFor("journal-1", "2026-09-02"),
			dayRecord("r2", "2026-09-02"),
		);

		await expect(store.scanJournalConfigs(userId)).resolves.toEqual({
			"journal-1/config.json": expect.objectContaining({
				data: expect.objectContaining({ name: "One" }),
			}),
			"journal-2/config.json": expect.objectContaining({
				data: expect.objectContaining({ name: "Two" }),
			}),
		});
	});

	it("scanJournalConfigs skips a journal directory with no config", async () => {
		const store = await makeStore();
		await store.put(
			userId,
			"journal-1/config.json",
			journalConfig("c1", "One"),
		);
		// A journal directory can exist without a config: a write that created
		// the directory and then failed, or a config that was removed outright
		// after a confirmed delete. It must be skipped, not throw.
		await mkdir(join(tempDir as string, userId, "journal-2"), {
			recursive: true,
		});
		await writeFile(
			join(tempDir as string, userId, "journal-2", "2026-09-01.json"),
			JSON.stringify({ updatedAt: 1, data: dayRecord("r1", "2026-09-01") }),
		);

		expect(Object.keys(await store.scanJournalConfigs(userId))).toEqual([
			"journal-1/config.json",
		]);
	});

	it("scanJournalConfigs reports tombstones so the caller can filter them", async () => {
		const store = await makeStore();
		await store.put(
			userId,
			"journal-1/config.json",
			journalConfig("c1", "One"),
		);
		await store.tombstone(userId, "journal-1/config.json");

		// The store returns what is on disk; deciding what counts as live is the
		// router's job, so tombstones must survive the scan.
		await expect(store.scanJournalConfigs(userId)).resolves.toEqual({
			"journal-1/config.json": expect.objectContaining({ deleted: true }),
		});
	});

	it("scan still covers every file, so a journal delete can tombstone them all", async () => {
		const store = await makeStore();
		await store.put(
			userId,
			"journal-1/config.json",
			journalConfig("c1", "One"),
		);
		await store.put(
			userId,
			recordPathFor("journal-1", "2026-09-01"),
			dayRecord("r1", "2026-09-01"),
		);
		await store.put(
			userId,
			"journal-2/config.json",
			journalConfig("c2", "Two"),
		);

		expect(Object.keys(await store.scan(userId)).sort()).toEqual([
			`journal-1/${recordFile("2026-09-01")}`,
			"journal-1/config.json",
			"journal-2/config.json",
		]);
	});

	it("scanEnvelopes and scan agree on which paths exist", async () => {
		const store = await makeStore();
		await store.put(
			userId,
			"journal-1/config.json",
			journalConfig("c1", "One"),
		);
		await store.put(
			userId,
			recordPathFor("journal-1", "2026-09-01"),
			dayRecord("r1", "2026-09-01"),
		);
		await store.tombstone(userId, "journal-2/config.json");

		const envelopes = await store.scanEnvelopes(userId);
		expect(Object.keys(envelopes).sort()).toEqual(
			Object.keys(await store.scan(userId)).sort(),
		);
	});

	// Browsing a journal's day records must only read that journal: a scoped
	// scan that leaked another journal's files would quietly reintroduce the
	// whole-store cost the narrow reads exist to avoid.
	it("scanJournalEnvelopes reads one journal and never another's files", async () => {
		const store = await makeStore();
		await store.put(
			userId,
			"journal-1/config.json",
			journalConfig("c1", "One"),
		);
		await store.put(
			userId,
			recordPathFor("journal-1", "2026-09-01"),
			dayRecord("r1", "2026-09-01"),
		);
		await store.put(
			userId,
			"journal-2/config.json",
			journalConfig("c2", "Two"),
		);
		await store.put(
			userId,
			recordPathFor("journal-2", "2026-09-02"),
			dayRecord("r2", "2026-09-02"),
		);

		await expect(
			store.scanJournalEnvelopes(userId, "journal-1"),
		).resolves.toEqual({
			"journal-1/config.json": expect.objectContaining({
				data: expect.objectContaining({ name: "One" }),
			}),
			[`journal-1/${recordFile("2026-09-01")}`]: expect.objectContaining({
				data: expect.objectContaining({ date: "2026-09-01" }),
			}),
		});
	});

	it("an unknown journal scans as empty rather than throwing", async () => {
		const store = await makeStore();
		await expect(
			store.scanJournalEnvelopes(userId, "missing"),
		).resolves.toEqual({});
	});

	// A windowed scan is the entry list's read path: it walks back from the
	// cursor (or the newest entry), newest first, never surfaces the journal
	// config as a row, and fills a page past tombstones so a short page really
	// does mean the end of the journal.
	it("a windowed scan walks back from the cursor, newest first", async () => {
		const store = await makeStore();
		await store.put(
			userId,
			"journal-1/config.json",
			journalConfig("c1", "One"),
		);
		for (const date of ["2026-09-01", "2026-09-02", "2026-09-03"]) {
			await store.put(
				userId,
				recordPathFor("journal-1", date),
				dayRecord(`r-${date}`, date),
			);
		}

		const envelopes = await store.scanJournalEnvelopes(userId, "journal-1", {
			cursor: recordFile("2026-09-03"),
			limit: 10,
		});
		expect(Object.keys(envelopes)).toEqual([
			`journal-1/${recordFile("2026-09-02")}`,
			`journal-1/${recordFile("2026-09-01")}`,
		]);

		// Without a cursor the window starts at the newest entry.
		const fromNewest = await store.scanJournalEnvelopes(userId, "journal-1", {
			limit: 2,
		});
		expect(Object.keys(fromNewest)).toEqual([
			`journal-1/${recordFile("2026-09-03")}`,
			`journal-1/${recordFile("2026-09-02")}`,
		]);
	});

	it("a windowed scan reads past tombstones to fill the limit", async () => {
		const store = await makeStore();
		for (const date of [
			"2026-09-01",
			"2026-09-02",
			"2026-09-03",
			"2026-09-04",
			"2026-09-05",
			"2026-09-06",
		]) {
			await store.put(
				userId,
				recordPathFor("journal-1", date),
				dayRecord(`r-${date}`, date),
			);
		}
		await store.tombstone(userId, recordPathFor("journal-1", "2026-09-04"));

		const envelopes = await store.scanJournalEnvelopes(userId, "journal-1", {
			cursor: recordFile("2026-09-05"),
			limit: 3,
		});
		// The tombstone reads but does not count toward the limit, so the scan
		// runs one file beyond the three positions the page spans.
		expect(Object.keys(envelopes)).toEqual([
			`journal-1/${recordFile("2026-09-04")}`,
			`journal-1/${recordFile("2026-09-03")}`,
			`journal-1/${recordFile("2026-09-02")}`,
			`journal-1/${recordFile("2026-09-01")}`,
		]);
	});

	it("an unknown user scans as empty rather than throwing", async () => {
		const store = await makeStore();
		await expect(store.scanJournalConfigs("nobody")).resolves.toEqual({});
		await expect(store.scan("nobody")).resolves.toEqual({});
	});

	it("refuses a path outside the journal grammar", async () => {
		const store = await makeStore();
		await expect(store.put(userId, "../escape.json", {})).rejects.toThrow();
		await expect(
			store.put(userId, `journal-1/${configFileName}.bak`, {}),
		).rejects.toThrow();
	});
});
