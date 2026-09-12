import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appRouter } from "../../shared/router.js";
import { FieldType, type FieldValue } from "../../shared/types.js";

let tempDir: string | undefined;

afterEach(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  }
});

const demoUser = {
  iss: "http://localhost:8180/realms/memo-nest",
  aud: "memo-nest-frontend",
  sub: "user-123",
  preferred_username: "demo",
  email: "demo@memo-nest.local",
  name: "Demo User",
  exp: 1_700_000_000,
  realm_access: { roles: ["user", "offline_access"] },
};

const journalId = "journal-1";

describe("appRouter via caller", () => {
  it("greeting falls back to world without a name", async () => {
    const caller = appRouter.createCaller({ user: null });
    await expect(caller.greeting()).resolves.toEqual({ message: "Hello world" });
  });

  it("greeting uses the provided name", async () => {
    const caller = appRouter.createCaller({ user: null });
    await expect(caller.greeting({ name: "Dan" })).resolves.toEqual({
      message: "Hello Dan",
    });
  });

  it("me rejects unauthenticated callers with UNAUTHORIZED", async () => {
    const caller = appRouter.createCaller({ user: null });
    await expect(caller.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("me maps the authenticated user's claims", async () => {
    const caller = appRouter.createCaller({ user: demoUser });
    const result = await caller.me();
    expect(result).toMatchObject({
      id: "user-123",
      username: "demo",
      email: "demo@memo-nest.local",
      fullName: "Demo User",
      realmRoles: ["user", "offline_access"],
      issuer: "http://localhost:8180/realms/memo-nest",
    });
    expect(result.sessionExpiresAt).toBe(
      new Date(1_700_000_000 * 1000).toISOString()
    );
    expect(result.claims.sub).toBe("user-123");
  });

  it("rejects storeDayRecord for unauthenticated callers", async () => {
    const caller = appRouter.createCaller({ user: null });
    await expect(
      caller.storeDayRecord({
        journalId,
        dayRecord: dayRecordFixture("2026-09-01"),
      })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("rejects getDayRecord for unauthenticated callers", async () => {
    const caller = appRouter.createCaller({ user: null });
    await expect(caller.getDayRecord({ journalId, date: "2026-09-01" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("rejects storeDayRecord with an invalid date format", async () => {
    const caller = appRouter.createCaller({ user: demoUser });
    await expect(
      caller.storeDayRecord({
        journalId,
        dayRecord: dayRecordFixture("01/09/2026"),
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("rejects storeDayRecord when the journal has not been created yet", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

    await expect(
      caller.storeDayRecord({
        journalId,
        dayRecord: dayRecordFixture("2026-09-01"),
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("persists a day record as a .json file keyed by date", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });
    const dayRecord = dayRecordFixture("2026-09-01");

    await caller.storeJournalConfig({
      journalId,
      config: journalConfigFixture("Travel Diary"),
    });
    const { path } = await caller.storeDayRecord({ journalId, dayRecord });

    expect(path).toBe(join(tempDir, "user-123", journalId, "2026-09-01.json"));
    const onDisk = JSON.parse(await readFile(path, "utf8"));
    expect(onDisk).toEqual(dayRecord);
  });

  it("retrieves a previously stored day record", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });
    const dayRecord = dayRecordFixture("2026-09-01");

    await caller.storeJournalConfig({
      journalId,
      config: journalConfigFixture("Travel Diary"),
    });
    await caller.storeDayRecord({ journalId, dayRecord });

    await expect(caller.getDayRecord({ journalId, date: "2026-09-01" })).resolves.toEqual(
      dayRecord
    );
  });

  it("throws NOT_FOUND when no day record exists for a date", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

    await expect(
      caller.getDayRecord({ journalId, date: "2026-09-01" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("storeFormEntry creates a day record when none exists", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

    await caller.storeJournalConfig({
      journalId,
      config: journalConfigFixture("Travel Diary"),
    });

    const formEntry = {
      id: "daily-1",
      formId: "daily-form",
      fieldValues: [fieldValueFixture("v1", "mood", "great")],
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
      dailyFormEntry: formEntry,
      quickFormEntries: [],
    });
  });

  it("storeFormEntry overwrites the daily form entry when one exists", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

    await caller.storeJournalConfig({
      journalId,
      config: journalConfigFixture("Travel Diary"),
    });

    const original = {
      id: "daily-1",
      formId: "daily-form",
      fieldValues: [fieldValueFixture("v1", "mood", "great")],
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
      fieldValues: [fieldValueFixture("v3", "mood", "tired")],
    };
    const result = await caller.storeFormEntry({
      journalId,
      date: "2026-09-01",
      formEntry: replacement,
      entryType: "daily",
    });

    expect(result.dailyFormEntry).toEqual(replacement);
    expect(result.quickFormEntries).toHaveLength(0);
  });

  it("storeFormEntry appends to quick form entries", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

    await caller.storeJournalConfig({
      journalId,
      config: journalConfigFixture("Travel Diary"),
    });

    const first = {
      id: "quick-1",
      formId: "quick-form",
      fieldValues: [fieldValueFixture("v1", "tired", "false")],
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
      fieldValues: [fieldValueFixture("v2", "hungry", "true")],
    };
    const result = await caller.storeFormEntry({
      journalId,
      date: "2026-09-01",
      formEntry: second,
      entryType: "quick",
    });

    expect(result.quickFormEntries).toEqual([first, second]);
  });

  it("reports journalExists false before the journal is created", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

    await expect(caller.journalExists({ journalId })).resolves.toEqual({
      exists: false,
    });
  });

  it("reports journalExists true after the journal is created", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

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
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

    await expect(
      caller.journalExistsByName({ name: "Travel Diary" })
    ).resolves.toEqual({ exists: false });

    await caller.storeJournalConfig({
      journalId,
      config: journalConfigFixture("Travel Diary"),
    });

    await expect(
      caller.journalExistsByName({ name: "Travel Diary" })
    ).resolves.toEqual({ exists: true });
    await expect(
      caller.journalExistsByName({ name: "Other Diary" })
    ).resolves.toEqual({ exists: false });
  });

  it("rejects storeJournalConfig with a non-unique name", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

    await caller.storeJournalConfig({
      journalId,
      config: journalConfigFixture("Travel Diary"),
    });

    await expect(
      caller.storeJournalConfig({
        journalId: "journal-2",
        config: journalConfigFixture("Travel Diary"),
      })
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("allows storeJournalConfig to reuse a name within the same journal", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

    await caller.storeJournalConfig({
      journalId,
      config: journalConfigFixture("Travel Diary"),
    });

    await expect(
      caller.storeJournalConfig({
        journalId,
        config: journalConfigFixture("Travel Diary"),
      })
    ).resolves.toMatchObject({ path: expect.stringContaining("config.json") });
  });

  it("rejects listJournals for unauthenticated callers", async () => {
    const caller = appRouter.createCaller({ user: null });
    await expect(caller.listJournals()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("returns an empty list when the user has no journals", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

    await expect(caller.listJournals()).resolves.toEqual([]);
  });

  it("lists the journals the user has created", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

    await caller.storeJournalConfig({
      journalId,
      config: journalConfigFixture("Aaa Goals"),
    });
    await caller.storeJournalConfig({
      journalId: "journal-2",
      config: journalConfigFixture("Travel Diary"),
    });

    await expect(caller.listJournals()).resolves.toEqual([
      { ...journalConfigFixture("Aaa Goals"), id: "config-1" },
      { ...journalConfigFixture("Travel Diary"), id: "config-1" },
    ]);
  });

  it("rejects deleteJournal for unauthenticated callers", async () => {
    const caller = appRouter.createCaller({ user: null });
    await expect(
      caller.deleteJournal({ journalId })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("throws NOT_FOUND when deleting a journal that does not exist", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

    await expect(caller.deleteJournal({ journalId })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("deletes a journal and removes it from the list", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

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
    const caller = appRouter.createCaller({ user: null });
    await expect(
      caller.getJournalConfig({ journalId })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("throws NOT_FOUND from getJournalConfig for a missing journal", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });

    await expect(
      caller.getJournalConfig({ journalId })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("returns the stored config from getJournalConfig", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "memonest-router-"));
    process.env.DATA_DIR = tempDir;
    const caller = appRouter.createCaller({ user: demoUser });
    const config = journalConfigFixture("Travel Diary");

    await caller.storeJournalConfig({ journalId, config });

    await expect(caller.getJournalConfig({ journalId })).resolves.toEqual(
      config
    );
  });
});

const journalConfigFixture = (name: string) => ({
  id: "config-1",
  name,
  dailyFormConfiguration: {
    id: "daily-form-config",
    groups: [],
  },
  quickFormConfiguration: {
    id: "quick-form-config",
    groups: [],
  },
});

const dayRecordFixture = (date: string) => ({
  id: "record-1",
  date,
  dailyFormEntry: {
    id: "daily-1",
    formId: "daily-form",
    fieldValues: [
      fieldValueFixture("v1", "mood", "great"),
    ],
  },
  quickFormEntries: [
    {
      id: "quick-1",
      formId: "quick-form",
      fieldValues: [fieldValueFixture("v2", "tired", "false")],
    },
  ],
});

const fieldValueFixture = (
  id: string,
  fieldId: string,
  value: string
): FieldValue => ({
  id,
  fieldConfig: {
    id: fieldId,
    name: `Field ${fieldId}`,
    label: `Field ${fieldId}`,
    type: FieldType.Text,
  },
  value,
});
