import { z } from "zod";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TRPCError } from "@trpc/server";
import {
  router,
  publicProcedure,
  protectedProcedure,
  AuthenticatedUser,
} from "./trpc.js";
import {
  FieldType,
  type DayRecord,
  type DayRecordPayload,
  type JournalConfiguration,
} from "./types.js";

const dayRecordByIdInputSchema = z.object({
  dayRecordId: z.string(),
});

const deleteDayRecordInputSchema = z.object({
  dayRecordId: z.string(),
});


const textFieldSchema = z.object({
  id: z.string(),
  name: z.string(),
  label: z.string(),
  type: z.literal(FieldType.Text),
});

const numberFieldSchema = z.object({
  id: z.string(),
  name: z.string(),
  label: z.string(),
  type: z.literal(FieldType.Number),
});

const booleanFieldSchema = z.object({
  id: z.string(),
  name: z.string(),
  label: z.string(),
  type: z.literal(FieldType.Boolean),
});

const multiselectFieldSchema = z.object({
  id: z.string(),
  name: z.string(),
  label: z.string(),
  type: z.literal(FieldType.Multiselect),
  options: z.array(z.string()),
});

const formFieldConfigurationSchema = z.discriminatedUnion("type", [
  textFieldSchema,
  numberFieldSchema,
  booleanFieldSchema,
  multiselectFieldSchema,
]);

const fieldGroupSchema = z.object({
  id: z.string(),
  name: z.string(),
  fields: z.array(formFieldConfigurationSchema),
});

const formConfigurationSchema = z.object({
  id: z.string(),
  groups: z.array(fieldGroupSchema),
});

const journalConfigSchema = z.object({
  id: z.string(),
  name: z.string().min(1, "name must not be empty"),
  dailyFormConfiguration: formConfigurationSchema,
  quickFormConfiguration: formConfigurationSchema,
});

const fieldValueSchema = z.object({
  id: z.string(),
  fieldConfig: formFieldConfigurationSchema,
  value: z.string(),
});

const formEntrySchema = z.object({
  id: z.string(),
  formId: z.string(),
  fieldValues: z.array(fieldValueSchema),
});

const storeFormEntryInputSchema = z.object({
  journalId: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
  formEntry: formEntrySchema,
  entryType: z.enum(["daily", "quick"]),
});

const dayRecordSchema = z.object({
  id: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
  dailyFormEntry: formEntrySchema,
  quickFormEntries: z.array(formEntrySchema),
});

const storeDayRecordInputSchema = z.object({
  journalId: z.string(),
  dayRecord: dayRecordSchema,
});

const getDayRecordInputSchema = z.object({
  journalId: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
});

const journalExistsInputSchema = z.object({
  journalId: z.string(),
});

const journalExistsByNameInputSchema = z.object({
  name: z.string().min(1, "name must not be empty"),
});


const storeJournalConfigInputSchema = z.object({
  journalId: z.string(),
  config: journalConfigSchema,
});

function isEnoent(err: unknown): boolean {
  return (
    err instanceof Error &&
    "code" in err &&
    (err as NodeJS.ErrnoException).code === "ENOENT"
  );
}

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

function dataDir(): string {
  return process.env.DATA_DIR ?? "data";
}

function userDirFor(userId: string): string {
  return join(dataDir(), userId);
}

async function journalDirExists(userId: string, journalId: string): Promise<boolean> {
  try {
    await stat(join(userDirFor(userId), journalId));
    return true;
  } catch (err) {
    if (isEnoent(err)) return false;
    throw err;
  }
}

async function userHasJournalNamed(
  userId: string,
  name: string,
  excludeJournalId?: string,
): Promise<boolean> {
  let entries;
  try {
    entries = await withFsRetry(() =>
      readdir(userDirFor(userId), { withFileTypes: true }),
    );
  } catch (err) {
    if (isEnoent(err)) return false;
    throw err;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === excludeJournalId) continue;
    try {
      const raw = await readFile(join(userDirFor(userId), entry.name, "config.json"), "utf8");
      const config = journalConfigSchema.parse(JSON.parse(raw));
      if (config.name === name) return true;
    } catch {
      // A journal without a readable config cannot claim the name.
      continue;
    }
  }
  return false;
}

export interface MePayload {
  id: string;
  username: string | null;
  email: string | null;
  fullName: string | null;
  realmRoles: string[];
  issuer: string | null;
  sessionExpiresAt: string | null;
  claims: AuthenticatedUser;
}


export const appRouter = router({
  greeting: publicProcedure
    .input(z.object({ name: z.string().optional() }).optional())
    .query(({ input }) => {
      return { message: `Hello ${input?.name ?? "world"}` };
    }),

  me: protectedProcedure.query(({ ctx }): MePayload => {
    const user = ctx.user;
    return {
      id: user.sub,
      username: user.preferred_username ?? null,
      email: user.email ?? null,
      fullName: user.name ?? null,
      realmRoles: user.realm_access?.roles ?? [],
      issuer: user.iss ?? null,
      sessionExpiresAt:
        typeof user.exp === "number"
          ? new Date(user.exp * 1000).toISOString()
          : null,
      claims: user,
    };
  }),

  storeJournalConfig: protectedProcedure
    .input(storeJournalConfigInputSchema)
    .mutation(async ({ ctx, input }) => {
      if (
        await userHasJournalNamed(
          ctx.user.sub,
          input.config.name,
          input.journalId,
        )
      ) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `A journal named "${input.config.name}" already exists`,
        });
      }
      const journalDir = join(userDirFor(ctx.user.sub), input.journalId);
      await mkdir(journalDir, { recursive: true });
      const filePath = join(journalDir, "config.json");
      await writeFile(filePath, JSON.stringify(input.config, null, 2));
      return { path: filePath };
    }),

  journalExists: protectedProcedure
    .input(journalExistsInputSchema)
    .query(async ({ ctx, input }) => ({
      exists: await journalDirExists(ctx.user.sub, input.journalId),
    })),

  journalExistsByName: protectedProcedure
    .input(journalExistsByNameInputSchema)
    .query(async ({ ctx, input }) => ({
      exists: await userHasJournalNamed(ctx.user.sub, input.name),
    })),

  getJournalConfig: protectedProcedure
    .input(journalExistsInputSchema)
    .query(async ({ ctx, input }): Promise<JournalConfiguration> => {
      const filePath = join(
        userDirFor(ctx.user.sub),
        input.journalId,
        "config.json",
      );
      try {
        const raw = await withFsRetry(() => readFile(filePath, "utf8"));
        return journalConfigSchema.parse(JSON.parse(raw));
      } catch (err) {
        if (isEnoent(err)) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: `Journal ${input.journalId} does not exist`,
          });
        }
        throw err;
      }
    }),

  listJournals: protectedProcedure.query(
    async ({ ctx }): Promise<JournalConfiguration[]> => {
      let entries;
      try {
        entries = await withFsRetry(() =>
          readdir(userDirFor(ctx.user.sub), { withFileTypes: true }),
        );
      } catch (err) {
        if (isEnoent(err)) return [];
        throw err;
      }
      const journals: JournalConfiguration[] = [];
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        try {
          const raw = await readFile(
            join(userDirFor(ctx.user.sub), entry.name, "config.json"),
            "utf8",
          );
          journals.push(journalConfigSchema.parse(JSON.parse(raw)));
        } catch {
          // A directory without a readable config is not a configured journal.
          continue;
        }
      }
      return journals.sort((a, b) => a.name.localeCompare(b.name));
    },
  ),

  deleteJournal: protectedProcedure
    .input(journalExistsInputSchema)
    .mutation(async ({ ctx, input }) => {
      const journalDir = join(userDirFor(ctx.user.sub), input.journalId);
      if (!(await journalDirExists(ctx.user.sub, input.journalId))) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Journal ${input.journalId} does not exist`,
        });
      }
      await withFsRetry(() => rm(journalDir, { recursive: true, force: true }));
      return { path: journalDir };
    }),

  storeDayRecord: protectedProcedure
    .input(storeDayRecordInputSchema)
    .mutation(async ({ ctx, input }) => {
      if (!(await journalDirExists(ctx.user.sub, input.journalId))) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Journal ${input.journalId} has not been created yet; store journal config first`,
        });
      }
      const filePath = join(
        userDirFor(ctx.user.sub),
        input.journalId,
        `${input.dayRecord.date}.json`,
      );
      await writeFile(filePath, JSON.stringify(input.dayRecord, null, 2));
      return { path: filePath };
    }),

  storeFormEntry: protectedProcedure
    .input(storeFormEntryInputSchema)
    .mutation(async ({ ctx, input }): Promise<DayRecord> => {
      if (!(await journalDirExists(ctx.user.sub, input.journalId))) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Journal ${input.journalId} has not been created yet; store journal config first`,
        });
      }
      const filePath = join(
        userDirFor(ctx.user.sub),
        input.journalId,
        `${input.date}.json`,
      );
      let dayRecord: DayRecord;
      try {
        const raw = await withFsRetry(() => readFile(filePath, "utf8"));
        dayRecord = dayRecordSchema.parse(JSON.parse(raw));
      } catch (err) {
        if (isEnoent(err)) {
          dayRecord = {
            id: crypto.randomUUID(),
            date: input.date,
            dailyFormEntry: {
              id: crypto.randomUUID(),
              formId: "",
              fieldValues: [],
            },
            quickFormEntries: [],
          };
        } else {
          throw err;
        }
      }
      if (input.entryType === "daily") {
        dayRecord.dailyFormEntry = input.formEntry;
      } else {
        dayRecord.quickFormEntries.push(input.formEntry);
      }
      await writeFile(filePath, JSON.stringify(dayRecord, null, 2));
      return dayRecord;
    }),

  getDayRecord: protectedProcedure
    .input(getDayRecordInputSchema)
    .query(async ({ ctx, input }): Promise<DayRecord> => {
      const dataDir = process.env.DATA_DIR ?? "data";
      const userDir = join(dataDir, ctx.user.sub);
      const filePath = join(userDir, `/${input.journalId}/${input.date}.json`);
      try {
        const raw = await readFile(filePath, "utf8");
        return dayRecordSchema.parse(JSON.parse(raw));
      } catch (err) {
        const isMissing =
          err instanceof Error &&
          "code" in err &&
          (err as NodeJS.ErrnoException).code === "ENOENT";
        if (isMissing) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: `No day record found for date ${input.date} in journal ${input.journalId}`,
          });
        }
        throw err;
      }
    }),

  listDayRecords: protectedProcedure
    .input(journalExistsInputSchema)
    .query(async ({ ctx, input }): Promise<DayRecordPayload[]> => {
      const journalDir = join(userDirFor(ctx.user.sub), input.journalId);
      let entries;
      try {
        entries = await withFsRetry(() =>
          readdir(journalDir, { withFileTypes: true }),
        );
      } catch (err) {
        if (isEnoent(err)) return [];
        throw err;
      }
      const results: DayRecordPayload[] = [];
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
        const filePath = join(journalDir, entry.name);
        try {
          const raw = await readFile(filePath, "utf8");
          const record = dayRecordSchema.parse(JSON.parse(raw));
          results.push({ fileName: entry.name, id: record.id });
        } catch {
          // Skip files that are not valid day records.
          continue;
        }
      }
      return results.sort((a, b) => a.fileName.localeCompare(b.fileName));
    }),

  getDayRecordById: protectedProcedure
    .input(dayRecordByIdInputSchema)
    .query(
      async ({
        ctx,
        input,
      }): Promise<{ record: DayRecord; journal: JournalConfiguration }> => {
        let entries;
        try {
          entries = await withFsRetry(() =>
            readdir(userDirFor(ctx.user.sub), { withFileTypes: true }),
          );
        } catch (err) {
          if (isEnoent(err)) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: `No day record found with id ${input.dayRecordId}`,
            });
          }
          throw err;
        }
        for (const entry of entries) {
          if (!entry.isDirectory()) continue;
          const journalDir = join(userDirFor(ctx.user.sub), entry.name);
          let files;
          try {
            files = await withFsRetry(() =>
              readdir(journalDir, { withFileTypes: true }),
            );
          } catch {
            continue;
          }
          for (const file of files) {
            if (!file.isFile() || !file.name.endsWith(".json")) continue;
            const filePath = join(journalDir, file.name);
            try {
              const raw = await readFile(filePath, "utf8");
              const record = dayRecordSchema.parse(JSON.parse(raw));
              if (record.id === input.dayRecordId) {
                const configPath = join(journalDir, "config.json");
                const configRaw = await readFile(configPath, "utf8");
                const journal = journalConfigSchema.parse(
                  JSON.parse(configRaw),
                );
                return { record, journal };
              }
            } catch {
              continue;
            }
          }
        }
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `No day record found with id ${input.dayRecordId}`,
        });
      },
    ),

  deleteDayRecord: protectedProcedure
    .input(deleteDayRecordInputSchema)
    .mutation(async ({ ctx, input }) => {
      let entries;
      try {
        entries = await withFsRetry(() =>
          readdir(userDirFor(ctx.user.sub), { withFileTypes: true }),
        );
      } catch (err) {
        if (isEnoent(err)) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: `No day record found with id ${input.dayRecordId}`,
          });
        }
        throw err;
      }
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const journalDir = join(userDirFor(ctx.user.sub), entry.name);
        let files;
        try {
          files = await withFsRetry(() =>
            readdir(journalDir, { withFileTypes: true }),
          );
        } catch {
          continue;
        }
        for (const file of files) {
          if (!file.isFile() || !file.name.endsWith(".json")) continue;
          const filePath = join(journalDir, file.name);
          try {
            const raw = await readFile(filePath, "utf8");
            const record = dayRecordSchema.parse(JSON.parse(raw));
            if (record.id === input.dayRecordId) {
              await rm(filePath);
              return { path: filePath };
            }
          } catch {
            continue;
          }
        }
      }
      throw new TRPCError({
        code: "NOT_FOUND",
        message: `No day record found with id ${input.dayRecordId}`,
      });
    }),
});

export type AppRouter = typeof appRouter;
