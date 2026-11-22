import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAppRouter } from "../../shared/router.js";
import { nodeFsStore } from "../src/fsStore.js";
import {
	FieldType,
	type FieldSubmission,
	type MoodFieldConfiguration,
	type PillBoxFieldConfiguration,
	type TextFieldConfiguration,
} from "../../shared/types.js";
let tempDir: string | undefined;

afterEach(async () => {
	if (tempDir) {
		await rm(tempDir, { recursive: true, force: true });
		tempDir = undefined;
	}
});

const demoUser = {
	sub: "user-123",
	username: "demo",
	email: "demo@memo-nest.local",
	email_verified: true,
};

// Builds a router whose storage root is the test's temp dir. The store only
// touches disk on the first write, so creating the caller stays synchronous.
// Tests that never touch storage (auth-only) still need a root; an unused path
// is harmless because it is never written.
const makeCaller = (user: typeof demoUser | null = demoUser) =>
	createAppRouter({
		storage: nodeFsStore(tempDir ?? join(tmpdir(), "memonest-router-noop")),
	}).createCaller({ user });

const journalId = "journal-1";

// Day record ids are UUIDs embedded in their filenames; a date-derived value
// keeps the expected paths deterministic.
const idForDate = (date: string) =>
	`00000000-0000-4000-8000-${date.replace(/-/g, "")}`;

describe("appRouter via caller", () => {
	it("greeting falls back to world without a name", async () => {
		const caller = makeCaller(null);
		await expect(caller.greeting()).resolves.toEqual({
			message: "Hello world",
		});
	});

	it("greeting uses the provided name", async () => {
		const caller = makeCaller(null);
		await expect(caller.greeting({ name: "Dan" })).resolves.toEqual({
			message: "Hello Dan",
		});
	});

	it("me rejects unauthenticated callers with UNAUTHORIZED", async () => {
		const caller = makeCaller(null);
		await expect(caller.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	});

	it("me maps the authenticated user's claims", async () => {
		const caller = makeCaller(demoUser);
		const result = await caller.me();
		expect(result).toMatchObject({
			id: "user-123",
			username: "demo",
			email: "demo@memo-nest.local",
			fullName: null,
		});
		expect(result.claims.sub).toBe("user-123");
		expect(result.claims.email_verified).toBe(true);
	});

	it("rejects storeDayRecord for unauthenticated callers", async () => {
		const caller = makeCaller(null);
		await expect(
			caller.storeDayRecord({
				journalId,
				dayRecord: dayRecordFixture("2026-09-01"),
			}),
		).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	});

	it("rejects getDayRecord for unauthenticated callers", async () => {
		const caller = makeCaller(null);
		await expect(
			caller.getDayRecord({ journalId, date: "2026-09-01" }),
		).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	});

	it("rejects storeDayRecord with an invalid date format", async () => {
		const caller = makeCaller(demoUser);
		await expect(
			caller.storeDayRecord({
				journalId,
				dayRecord: dayRecordFixture("01/09/2026"),
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	it("rejects storeDayRecord when the journal has not been created yet", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await expect(
			caller.storeDayRecord({
				journalId,
				dayRecord: dayRecordFixture("2026-09-01"),
			}),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("persists a day record as a .json file keyed by date", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);
		const dayRecord = dayRecordFixture("2026-09-01");

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});
		const { path } = await caller.storeDayRecord({ journalId, dayRecord });

		expect(path).toBe(
			`${journalId}/2026-09-01_${dayRecord.id}.json`,
		);
		const onDisk = JSON.parse(
			await readFile(join(tempDir, "user-123", path), "utf8"),
		) as { updatedAt: number; data?: unknown; deleted?: boolean };
		expect(onDisk.data).toEqual(dayRecord);
		expect(onDisk.updatedAt).toEqual(expect.any(Number));
		expect(onDisk.deleted).toBeUndefined();
	});

	it("retrieves a previously stored day record", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);
		const dayRecord = dayRecordFixture("2026-09-01");

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});
		await caller.storeDayRecord({ journalId, dayRecord });

		await expect(
			caller.getDayRecord({ journalId, date: "2026-09-01" }),
		).resolves.toEqual(dayRecord);
	});

	// The journalId argument exists so the lookup reads one journal's files
	// instead of every day record the user owns. These cover the three cases
	// that scoping has to keep straight: it finds a match, it reports no match
	// rather than falling back to a global search, and omitting it still works.
	it("getDayRecordById finds a record when the journal matches", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);
		const dayRecord = dayRecordFixture("2026-09-01");

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});
		await caller.storeDayRecord({ journalId, dayRecord });

		await expect(
			caller.getDayRecordById({ dayRecordId: dayRecord.id, journalId }),
		).resolves.toEqual({
			record: dayRecord,
			journal: journalConfigFixture("Travel Diary"),
		});
	});

	it("getDayRecordById does not find a record in a different journal", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);
		const dayRecord = dayRecordFixture("2026-09-01");

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});
		await caller.storeJournalConfig({
			journalId: "journal-2",
			config: { ...journalConfigFixture("Other"), id: "config-2" },
		});
		await caller.storeDayRecord({ journalId, dayRecord });

		await expect(
			caller.getDayRecordById({
				dayRecordId: dayRecord.id,
				journalId: "journal-2",
			}),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("getDayRecordById searches every journal when journalId is omitted", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);
		const dayRecord = dayRecordFixture("2026-09-01");

		await caller.storeJournalConfig({
			journalId: "journal-2",
			config: { ...journalConfigFixture("Other"), id: "config-2" },
		});
		await caller.storeDayRecord({ journalId: "journal-2", dayRecord });

		await expect(
			caller.getDayRecordById({ dayRecordId: dayRecord.id }),
		).resolves.toMatchObject({
			record: dayRecord,
			journal: { name: "Other" },
		});
	});

	it("listJournals returns only the id and name, not the form configuration", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});

		const [journal] = await caller.listJournals();
		expect(Object.keys(journal).sort()).toEqual(["id", "name"]);
	});

	it("throws NOT_FOUND when no day record exists for a date", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await expect(
			caller.getDayRecord({ journalId, date: "2026-09-01" }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("storeFormEntry creates a day record when none exists", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});

		const formEntry = {
			id: "daily-1",
			formId: "daily-form",
			formConfiguration: { id: "daily-form", name: "Daily", groups: [] },
			submissions: [fieldSubmissionFixture("v1", "mood", "great")],
		};
		const result = await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			formEntry,
			entryType: "daily",
		});

		expect(result).toMatchObject({
			id: expect.any(String),
			date: "2026-09-01",
			dailyFormEntries: [formEntry],
			quickFormEntries: [],
		});
	});

	it("round-trips a pill box field and its selected options", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);
		const pillBoxField = {
			id: "tags",
			name: "Tags",
			label: "Tags",
			summary: true,
			type: FieldType.PillBox,
			options: ["Deep work", "Admin", "Exercise"],
		} satisfies PillBoxFieldConfiguration;

		await caller.storeJournalConfig({
			journalId,
			config: {
				...journalConfigFixture("Travel Diary"),
				dailyForms: [
					{
						id: "daily-form-config",
						name: "Daily",
						groups: [
							{ id: "group-1", name: "Today", fields: [pillBoxField] },
						],
					},
				],
			},
		});

		const stored = await caller.getJournalConfig({ journalId });
		expect(stored.dailyForms[0].groups[0].fields).toEqual([pillBoxField]);

		await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			entryType: "daily",
			formEntry: {
				id: "daily-1",
				formId: "daily-form-config",
				formConfiguration: {
					id: "daily-form-config",
					name: "Daily",
					groups: [{ id: "group-1", name: "Today", fields: [pillBoxField] }],
				},
				submissions: [
					{
						id: "v1",
						fieldId: pillBoxField.id,
						value: ["Admin", "Exercise"],
					},
				],
			},
		});

		const record = await caller.getDayRecord({ journalId, date: "2026-09-01" });
		expect(record.dailyFormEntries[0].submissions[0].value).toEqual([
			"Admin",
			"Exercise",
		]);
		const [listItem] = await caller.listDayRecords({ journalId });
		expect(listItem.summary).toBe("Admin, Exercise");
	});

	it("storeFormEntry overwrites the daily form entry when one exists", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});

		const original = {
			id: "daily-1",
			formId: "daily-form",
			formConfiguration: { id: "daily-form", name: "Daily", groups: [] },
			submissions: [fieldSubmissionFixture("v1", "mood", "great")],
		};
		await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			formEntry: original,
			entryType: "daily",
		});

		const replacement = {
			id: "daily-2",
			formId: "daily-form",
			formConfiguration: { id: "daily-form", name: "Daily", groups: [] },
			submissions: [fieldSubmissionFixture("v3", "mood", "tired")],
		};
		const result = await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			formEntry: replacement,
			entryType: "daily",
		});

		expect(result.dailyFormEntries).toEqual([replacement]);
		expect(result.quickFormEntries).toHaveLength(0);
	});

	it("storeFormEntry appends to quick form entries", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});

		const first = {
			id: "quick-1",
			formId: "quick-form",
			formConfiguration: { id: "quick-form", name: "Quick", groups: [] },
			time: "09:15:30",
			submissions: [fieldSubmissionFixture("v1", "tired", "false")],
		};
		await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			formEntry: first,
			entryType: "quick",
		});

		const second = {
			id: "quick-2",
			formId: "quick-form",
			formConfiguration: { id: "quick-form", name: "Quick", groups: [] },
			time: "17:45:05",
			submissions: [fieldSubmissionFixture("v2", "hungry", "true")],
		};
		const result = await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			formEntry: second,
			entryType: "quick",
		});

		expect(result.quickFormEntries).toEqual([first, second]);
	});

	it("storeFormEntry rejects a quick entry without a second-precision time", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});

		await expect(
			caller.storeFormEntry({
				journalId,
				date: "2026-09-01",
				entryType: "quick",
				formEntry: {
					id: "quick-1",
					formId: "quick-form",
					formConfiguration: { id: "quick-form", name: "Quick", groups: [] },
					time: "9:15",
					submissions: [],
				},
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	it("storeFormEntry replaces a quick entry when its id already exists", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});

		const entry = {
			id: "quick-1",
			formId: "quick-form",
			formConfiguration: { id: "quick-form", name: "Quick", groups: [] },
			time: "12:00:00",
			submissions: [fieldSubmissionFixture("v1", "tired", "false")],
		};
		await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			formEntry: entry,
			entryType: "quick",
		});
		const edited = {
			...entry,
			submissions: [fieldSubmissionFixture("v1", "tired", "true")],
		};
		const result = await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			formEntry: edited,
			entryType: "quick",
		});

		expect(result.quickFormEntries).toEqual([edited]);
	});

	it("storeFormEntry does not duplicate a replayed quick entry", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});

		const entry = {
			id: "quick-1",
			formId: "quick-form",
			formConfiguration: { id: "quick-form", name: "Quick", groups: [] },
			time: "12:00:00",
			submissions: [fieldSubmissionFixture("v1", "tired", "false")],
		};
		await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			formEntry: entry,
			entryType: "quick",
		});
		const result = await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			formEntry: entry,
			entryType: "quick",
		});

		expect(result.quickFormEntries).toEqual([entry]);
	});

	it("storeFormEntry keeps the record identity when the daily entry is replayed", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});

		const entry = {
			id: "daily-1",
			formId: "daily-form",
			formConfiguration: { id: "daily-form", name: "Daily", groups: [] },
			submissions: [fieldSubmissionFixture("v1", "mood", "great")],
		};
		const first = await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			formEntry: entry,
			entryType: "daily",
		});
		const second = await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			formEntry: entry,
			entryType: "daily",
		});

		expect(second.dailyFormEntries).toEqual([entry]);
		// The replayed identical entry is a no-op, so the day record generated on
		// first creation is preserved rather than replaced.
		expect(second.id).toBe(first.id);
	});

	it("reports journalExists false before the journal is created", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await expect(caller.journalExists({ journalId })).resolves.toEqual({
			exists: false,
		});
	});

	it("reports journalExists true after the journal is created", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});

		await expect(caller.journalExists({ journalId })).resolves.toEqual({
			exists: true,
		});
	});

	it("reports journalExistsByName by scanning configs", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await expect(
			caller.journalExistsByName({ name: "Travel Diary" }),
		).resolves.toEqual({ exists: false });

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});

		await expect(
			caller.journalExistsByName({ name: "Travel Diary" }),
		).resolves.toEqual({ exists: true });
		await expect(
			caller.journalExistsByName({ name: "Other Diary" }),
		).resolves.toEqual({ exists: false });
	});

	it("rejects storeJournalConfig with a non-unique name", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});

		await expect(
			caller.storeJournalConfig({
				journalId: "journal-2",
				config: journalConfigFixture("Travel Diary"),
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});

	it("allows storeJournalConfig to reuse a name within the same journal", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});

		await expect(
			caller.storeJournalConfig({
				journalId,
				config: journalConfigFixture("Travel Diary"),
			}),
		).resolves.toMatchObject({ path: expect.stringContaining("config.json") });
	});

	it("rejects listJournals for unauthenticated callers", async () => {
		const caller = makeCaller(null);
		await expect(caller.listJournals()).rejects.toMatchObject({
			code: "UNAUTHORIZED",
		});
	});

	it("returns an empty list when the user has no journals", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await expect(caller.listJournals()).resolves.toEqual([]);
	});

	it("lists the journals the user has created", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Aaa Goals"),
		});
		await caller.storeJournalConfig({
			journalId: "journal-2",
			config: journalConfigFixture("Travel Diary"),
		});

		await expect(caller.listJournals()).resolves.toEqual([
			{ id: "config-1", name: "Aaa Goals" },
			{ id: "config-1", name: "Travel Diary" },
		]);
	});

	it("rejects deleteJournal for unauthenticated callers", async () => {
		const caller = makeCaller(null);
		await expect(caller.deleteJournal({ journalId })).rejects.toMatchObject({
			code: "UNAUTHORIZED",
		});
	});

	it("throws NOT_FOUND when deleting a journal that does not exist", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await expect(caller.deleteJournal({ journalId })).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
	});

	it("deletes a journal and removes it from the list", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});
		await expect(caller.listJournals()).resolves.toHaveLength(1);

		await caller.deleteJournal({ journalId });

		await expect(caller.journalExists({ journalId })).resolves.toEqual({
			exists: false,
		});
		await expect(caller.listJournals()).resolves.toEqual([]);
	});

	it("rejects getJournalConfig for unauthenticated callers", async () => {
		const caller = makeCaller(null);
		await expect(caller.getJournalConfig({ journalId })).rejects.toMatchObject({
			code: "UNAUTHORIZED",
		});
	});

	it("throws NOT_FOUND from getJournalConfig for a missing journal", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await expect(caller.getJournalConfig({ journalId })).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
	});

	it("returns the stored config from getJournalConfig", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);
		const config = journalConfigFixture("Travel Diary");

		await caller.storeJournalConfig({ journalId, config });

		await expect(caller.getJournalConfig({ journalId })).resolves.toEqual(
			config,
		);
	});

	it("surfaces the first summary-marked field as the record summary", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});
		await caller.storeDayRecord({
			journalId,
			dayRecord: {
				...dayRecordFixture("2026-09-01"),
				dailyFormEntries: [
					{
						id: "daily-summary",
						formId: "daily-form",
						formConfiguration: {
							id: "daily-form",
							name: "Daily",
							groups: [
								{
									id: "group-1",
									name: "Today",
									fields: [
										textFieldFixture("notes"),
										textFieldFixture("mood", true),
										textFieldFixture("tired", true),
									],
								},
							],
						},
						submissions: [
							fieldSubmissionFixture("v1", "notes", "climbed a hill"),
							fieldSubmissionFixture("v2", "mood", "great"),
							fieldSubmissionFixture("v3", "tired", "false"),
						],
					},
				],
			},
		});

		await expect(caller.listDayRecords({ journalId })).resolves.toContainEqual(
			expect.objectContaining({
				id: idForDate("2026-09-01"),
				date: "2026-09-01",
				summary: "great",
				// The summary field is text, so it carries no tile signal.
				signal: null,
			}),
		);
	});

	it("reports a null summary when no field is marked summary", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});
		await caller.storeDayRecord({
			journalId,
			dayRecord: dayRecordFixture("2026-09-01"),
		});

		await expect(caller.listDayRecords({ journalId })).resolves.toContainEqual(
			expect.objectContaining({
				id: idForDate("2026-09-01"),
				summary: null,
			}),
		);
	});

	it("pages listDayRecords with a limit and cursor", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);
		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Paged"),
		});
		const dates = [
			"2026-09-01",
			"2026-09-02",
			"2026-09-03",
			"2026-09-04",
			"2026-09-05",
			"2026-09-06",
			"2026-09-07",
			"2026-09-08",
			"2026-09-09",
			"2026-09-10",
		];
		for (const date of dates) {
			await caller.storeDayRecord({
				journalId,
				dayRecord: dayRecordFixture(date),
			});
		}

		const page1 = await caller.listDayRecords({ journalId, limit: 4 });
		expect(page1.map((record) => record.date)).toEqual(
			dates.slice(6).reverse(),
		);

		const page2 = await caller.listDayRecords({
			journalId,
			cursor: page1[3].fileName,
			limit: 4,
		});
		expect(page2.map((record) => record.date)).toEqual(
			dates.slice(2, 6).reverse(),
		);

		const page3 = await caller.listDayRecords({
			journalId,
			cursor: page2[3].fileName,
			limit: 4,
		});
		expect(page3.map((record) => record.date)).toEqual(
			dates.slice(0, 2).reverse(),
		);

		// A cursor past the oldest row reads as an empty page, not an error.
		await expect(
			caller.listDayRecords({
				journalId,
				cursor: page3[page3.length - 1].fileName,
				limit: 4,
			}),
		).resolves.toEqual([]);
	});

	it("fills a listDayRecords page past tombstones so paging skips no row", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);
		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Paged"),
		});
		const dates = [
			"2026-09-01",
			"2026-09-02",
			"2026-09-03",
			"2026-09-04",
			"2026-09-05",
			"2026-09-06",
		];
		for (const date of dates) {
			await caller.storeDayRecord({
				journalId,
				dayRecord: dayRecordFixture(date),
			});
		}
		await caller.deleteDayRecord({ dayRecordId: idForDate("2026-09-04") });

		// The tombstone is read but not counted toward the limit, so the first
		// page is full and simply skips the deleted day.
		const page1 = await caller.listDayRecords({ journalId, limit: 3 });
		expect(page1.map((record) => record.date)).toEqual([
			"2026-09-06",
			"2026-09-05",
			"2026-09-03",
		]);

		const page2 = await caller.listDayRecords({
			journalId,
			cursor: page1[2].fileName,
			limit: 3,
		});
		expect(page2.map((record) => record.date)).toEqual([
			"2026-09-02",
			"2026-09-01",
		]);
	});

	it("rejects a listDayRecords limit above the page cap", async () => {
		const caller = makeCaller(demoUser);
		await expect(
			caller.listDayRecords({ journalId, limit: 501 }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	it("stores one daily entry per form", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: {
				...journalConfigFixture("Travel Diary"),
				dailyForms: [
					{ id: "daily-a", name: "Morning", groups: [] },
					{ id: "daily-b", name: "Evening", groups: [] },
				],
			},
		});

		const morning = dailyEntryFixture("daily-a", "Morning");
		const evening = dailyEntryFixture("daily-b", "Evening");
		await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			entryType: "daily",
			formEntry: morning,
		});
		const result = await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			entryType: "daily",
			formEntry: evening,
		});

		expect(result.dailyFormEntries).toEqual([morning, evening]);
	});

	it("replaces only the matching form's daily entry", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);

		await caller.storeJournalConfig({
			journalId,
			config: {
				...journalConfigFixture("Travel Diary"),
				dailyForms: [
					{ id: "daily-a", name: "Morning", groups: [] },
					{ id: "daily-b", name: "Evening", groups: [] },
				],
			},
		});

		const morning = dailyEntryFixture("daily-a", "Morning");
		const evening = dailyEntryFixture("daily-b", "Evening");
		await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			entryType: "daily",
			formEntry: morning,
		});
		await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			entryType: "daily",
			formEntry: evening,
		});
		const edited = dailyEntryFixture("daily-a", "Morning", "daily-a-edited");
		const result = await caller.storeFormEntry({
			journalId,
			date: "2026-09-01",
			entryType: "daily",
			formEntry: edited,
		});

		expect(result.dailyFormEntries).toEqual([edited, evening]);
	});

	it("summarises across daily forms and reports that field's tile signal", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
		const caller = makeCaller(demoUser);
		const moodField: MoodFieldConfiguration = {
			id: "mood",
			name: "Mood",
			label: "Mood",
			summary: true,
			type: FieldType.Mood,
			max: 10,
		};

		await caller.storeJournalConfig({
			journalId,
			config: journalConfigFixture("Travel Diary"),
		});
		await caller.storeDayRecord({
			journalId,
			dayRecord: {
				id: idForDate("2026-09-01"),
				date: "2026-09-01",
				dailyFormEntries: [
					{
						id: "daily-a",
						formId: "daily-a",
						formConfiguration: {
							id: "daily-a",
							name: "Morning",
							groups: [
								{
									id: "group-1",
									name: "Today",
									fields: [textFieldFixture("notes")],
								},
							],
						},
						submissions: [fieldSubmissionFixture("v1", "notes", "calm")],
					},
					{
						id: "daily-b",
						formId: "daily-b",
						formConfiguration: {
							id: "daily-b",
							name: "Evening",
							groups: [
								{
									id: "group-2",
									name: "Today",
									fields: [moodField],
								},
							],
						},
						submissions: [fieldSubmissionFixture("v2", "mood", "7")],
					},
				],
				quickFormEntries: [],
			},
		});

		await expect(caller.listDayRecords({ journalId })).resolves.toContainEqual(
			expect.objectContaining({
				summary: "7",
				signal: { value: 7, max: 10 },
			}),
		);
	});
});

const journalConfigFixture = (name: string) => ({
	id: "config-1",
	name,
	dailyForms: [{ id: "daily-form-config", name: "Daily", groups: [] }],
	quickForms: [{ id: "quick-form-config", name: "Quick", groups: [] }],
});

const dayRecordFixture = (date: string) => ({
	id: idForDate(date),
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

const dailyEntryFixture = (
	formId: string,
	formName: string,
	id = `${formId}-entry`,
) => ({
	id,
	formId,
	formConfiguration: { id: formId, name: formName, groups: [] },
	submissions: [fieldSubmissionFixture("v1", "mood", "great")],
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

const textFieldFixture = (
	id: string,
	summary = false,
): TextFieldConfiguration => ({
	id,
	name: `Field ${id}`,
	label: `Field ${id}`,
	summary,
	type: FieldType.Text,
});
