import { z } from "zod";
import { TRPCError } from "@trpc/server";
import {
  router,
  publicProcedure,
  protectedProcedure,
  type AuthenticatedUser,
} from "./trpc.js";
import type {
  DayRecord,
  DayRecordPayload,
  JournalConfiguration,
} from "./types.js";
import { applyFormEntry, emptyDayRecord } from "./dayRecordOps.js";
import type { FileStore } from "./fileStore.js";
import {
  configFileName,
  configPathFor,
  dayRecordPathFor,
  journalPathPattern,
} from "./paths.js";
import {
  dayRecordByIdInputSchema,
  dayRecordSchema,
  deleteDayRecordInputSchema,
  getDayRecordInputSchema,
  journalConfigSchema,
  journalExistsByNameInputSchema,
  journalExistsInputSchema,
  storeDayRecordInputSchema,
  storeFormEntryInputSchema,
  storeJournalConfigInputSchema,
  syncPullInputSchema,
  syncPushInputSchema,
  type SyncManifest,
} from "./schemas.js";

export interface RouterDeps {
  storage: FileStore;
}

export function createAppRouter({ storage }: RouterDeps) {
  async function journalExists(userId: string, journalId: string): Promise<boolean> {
    const envelope = await storage.get(userId, configPathFor(journalId));
    return envelope !== undefined && envelope.deleted !== true;
  }

  // Returns the journal config only when it exists and is not a tombstone.
  async function getLiveJournal(
    userId: string,
    journalId: string,
  ): Promise<JournalConfiguration | undefined> {
    const envelope = await storage.get(userId, configPathFor(journalId));
    if (!envelope || envelope.deleted === true) return undefined;
    return journalConfigSchema.parse(envelope.data);
  }

  async function userHasJournalNamed(
    userId: string,
    name: string,
    excludeJournalId?: string,
  ): Promise<boolean> {
    const manifest = await storage.scan(userId);
    for (const path of Object.keys(manifest)) {
      if (!path.endsWith(`/${configFileName}`)) continue;
      const journalId = path.slice(0, -configFileName.length - 1);
      if (journalId === excludeJournalId) continue;
      if (manifest[path].deleted === true) continue;
      const envelope = await storage.get(userId, path);
      if (!envelope || envelope.deleted === true) continue;
      const parsed = journalConfigSchema.safeParse(envelope.data);
      if (parsed.success && parsed.data.name === name) return true;
    }
    return false;
  }

  // Scans every day record across all journals for the entry id, mirroring the
  // server-side "the id is the key" lookup regardless of which journal holds it.
  async function findDayRecordByEntryId(
    userId: string,
    dayRecordId: string,
  ): Promise<{ path: string; record: DayRecord; journalId: string } | undefined> {
    const manifest = await storage.scan(userId);
    for (const path of Object.keys(manifest)) {
      const match = journalPathPattern.exec(path);
      if (!match || match[2] === configFileName) continue;
      if (manifest[path].deleted === true) continue;
      const envelope = await storage.get(userId, path);
      if (!envelope || envelope.deleted === true) continue;
      const parsed = dayRecordSchema.safeParse(envelope.data);
      if (parsed.success && parsed.data.id === dayRecordId) {
        return { path, record: parsed.data, journalId: match[1] };
      }
    }
    return undefined;
  }

  return router({
    greeting: publicProcedure
      .input(z.object({ name: z.string().optional() }).optional())
      .query(({ input }) => {
        return { message: `Hello ${input?.name ?? "world"}` };
      }),

    me: protectedProcedure.query(({ ctx }): MePayload => {
      const user = ctx.user;
      return {
        id: user.sub,
        username: typeof user.username === "string" ? user.username : null,
        email: user.email ?? null,
        fullName: user.name ?? null,
        claims: user,
      };
    }),

    storeJournalConfig: protectedProcedure
      .input(storeJournalConfigInputSchema)
      .mutation(async ({ ctx, input }) => {
        if (
          await userHasJournalNamed(ctx.user.sub, input.config.name, input.journalId)
        ) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `A journal named "${input.config.name}" already exists`,
          });
        }
        await storage.put(ctx.user.sub, configPathFor(input.journalId), input.config);
        return { path: configPathFor(input.journalId) };
      }),

    journalExists: protectedProcedure
      .input(journalExistsInputSchema)
      .query(async ({ ctx, input }) => ({
        exists: await journalExists(ctx.user.sub, input.journalId),
      })),

    journalExistsByName: protectedProcedure
      .input(journalExistsByNameInputSchema)
      .query(async ({ ctx, input }) => ({
        exists: await userHasJournalNamed(ctx.user.sub, input.name),
      })),

    getJournalConfig: protectedProcedure
      .input(journalExistsInputSchema)
      .query(async ({ ctx, input }): Promise<JournalConfiguration> => {
        const config = await getLiveJournal(ctx.user.sub, input.journalId);
        if (!config) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: `Journal ${input.journalId} does not exist`,
          });
        }
        return config;
      }),

    listJournals: protectedProcedure.query(
      async ({ ctx }): Promise<JournalConfiguration[]> => {
        const manifest = await storage.scan(ctx.user.sub);
        const journals: JournalConfiguration[] = [];
        for (const path of Object.keys(manifest)) {
          if (!path.endsWith(`/${configFileName}`)) continue;
          if (manifest[path].deleted === true) continue;
          const envelope = await storage.get(ctx.user.sub, path);
          if (!envelope || envelope.deleted === true) continue;
          const parsed = journalConfigSchema.safeParse(envelope.data);
          if (parsed.success) journals.push(parsed.data);
        }
        return journals.sort((a, b) => a.name.localeCompare(b.name));
      },
    ),

    deleteJournal: protectedProcedure
      .input(journalExistsInputSchema)
      .mutation(async ({ ctx, input }) => {
        if (!(await journalExists(ctx.user.sub, input.journalId))) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: `Journal ${input.journalId} does not exist`,
          });
        }
        // A journal delete is a delete of every file it holds: the config plus
        // all day records. Tombstones (not removals) so other devices converge.
        const prefix = `${input.journalId}/`;
        const manifest = await storage.scan(ctx.user.sub);
        for (const path of Object.keys(manifest)) {
          if (!path.startsWith(prefix)) continue;
          await storage.tombstone(ctx.user.sub, path);
        }
        return { path: configPathFor(input.journalId) };
      }),

    storeDayRecord: protectedProcedure
      .input(storeDayRecordInputSchema)
      .mutation(async ({ ctx, input }) => {
        if (!(await journalExists(ctx.user.sub, input.journalId))) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: `Journal ${input.journalId} has not been created yet; store journal config first`,
          });
        }
        const path = dayRecordPathFor(input.journalId, input.dayRecord.date);
        await storage.put(ctx.user.sub, path, input.dayRecord);
        return { path };
      }),

    storeFormEntry: protectedProcedure
      .input(storeFormEntryInputSchema)
      .mutation(async ({ ctx, input }): Promise<DayRecord> => {
        if (!(await journalExists(ctx.user.sub, input.journalId))) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: `Journal ${input.journalId} has not been created yet; store journal config first`,
          });
        }
        const path = dayRecordPathFor(input.journalId, input.date);
        const envelope = await storage.get(ctx.user.sub, path);
        const base =
          envelope && envelope.deleted !== true
            ? dayRecordSchema.parse(envelope.data)
            : emptyDayRecord(input.date);
        const merged = applyFormEntry(base, input.formEntry, input.entryType);
        await storage.put(ctx.user.sub, path, merged);
        return merged;
      }),

    getDayRecord: protectedProcedure
      .input(getDayRecordInputSchema)
      .query(async ({ ctx, input }): Promise<DayRecord> => {
        const envelope = await storage.get(
          ctx.user.sub,
          dayRecordPathFor(input.journalId, input.date),
        );
        if (!envelope || envelope.deleted === true) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: `No day record found for date ${input.date} in journal ${input.journalId}`,
          });
        }
        return dayRecordSchema.parse(envelope.data);
      }),

    listDayRecords: protectedProcedure
      .input(journalExistsInputSchema)
      .query(async ({ ctx, input }): Promise<DayRecordPayload[]> => {
        const manifest = await storage.scan(ctx.user.sub);
        const prefix = `${input.journalId}/`;
        const results: DayRecordPayload[] = [];
        for (const path of Object.keys(manifest)) {
          if (
            !path.startsWith(prefix) ||
            !path.endsWith(".json") ||
            path.endsWith(`/${configFileName}`)
          ) {
            continue;
          }
          if (manifest[path].deleted === true) continue;
          const envelope = await storage.get(ctx.user.sub, path);
          if (!envelope || envelope.deleted === true) continue;
          const parsed = dayRecordSchema.safeParse(envelope.data);
          if (parsed.success) {
            results.push({ fileName: path.slice(prefix.length), id: parsed.data.id });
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
          const found = await findDayRecordByEntryId(ctx.user.sub, input.dayRecordId);
          if (!found) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: `No day record found with id ${input.dayRecordId}`,
            });
          }
          const journal = await getLiveJournal(ctx.user.sub, found.journalId);
          if (!journal) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: `No journal found for day record ${input.dayRecordId}`,
            });
          }
          return { record: found.record, journal };
        },
      ),

    deleteDayRecord: protectedProcedure
      .input(deleteDayRecordInputSchema)
      .mutation(async ({ ctx, input }) => {
        const found = await findDayRecordByEntryId(ctx.user.sub, input.dayRecordId);
        if (!found) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: `No day record found with id ${input.dayRecordId}`,
          });
        }
        await storage.tombstone(ctx.user.sub, found.path);
        return { path: found.path };
      }),

    // Device-to-device sync. manifest/pull let a client find what it is
    // missing; push lets it hand over what it has. Everything is whole-file
    // last-write-wins by envelope revision, so both sides keep the same
    // logical paths and neither side needs a separate bookkeeping document.
    sync: router({
      manifest: protectedProcedure.query(
        async ({ ctx }): Promise<SyncManifest> => storage.scan(ctx.user.sub),
      ),

      pull: protectedProcedure
        .input(syncPullInputSchema)
        .query(async ({ ctx, input }) => {
          const remoteManifest = input?.remoteManifest ?? {};
          const local = await storage.scan(ctx.user.sub);
          const items = [];
          for (const path of Object.keys(local).sort()) {
            const server = local[path];
            if (server.updatedAt <= (remoteManifest[path]?.updatedAt ?? 0)) {
              continue;
            }
            // Never hand a tombstone to a device that has no record of the
            // path: it would fabricate phantom deletes and re-push forever.
            if (server.deleted === true && !remoteManifest[path]) {
              continue;
            }
            const envelope = await storage.get(ctx.user.sub, path);
            if (!envelope) continue;
            items.push({
              path,
              updatedAt: envelope.updatedAt,
              deleted: envelope.deleted,
              data: envelope.data,
            });
          }
          return { items };
        }),

      push: protectedProcedure
        .input(syncPushInputSchema)
        .mutation(async ({ ctx, input }) => {
          // Apply journal configs before their day records so a new journal
          // created offline resolves in time for `journalExists` below.
          const ordered = [...input.items].sort((a, b) => {
            const aConfig = a.path.endsWith(`/${configFileName}`) ? 0 : 1;
            const bConfig = b.path.endsWith(`/${configFileName}`) ? 0 : 1;
            return aConfig - bConfig;
          });

          const results: SyncPushResultItem[] = [];
          for (const item of ordered) {
            const match = journalPathPattern.exec(item.path);
            if (!match) continue; // schema already rejects these; stay defensive
            const isConfig = match[2] === configFileName;
            if (!isConfig && !(await journalExists(ctx.user.sub, match[1]))) {
              // The journal has not reached this server yet. Benign per-item
              // skip (not an error): the config push in the same batch, or a
              // later pull, converges it.
              results.push({ path: item.path, applied: false, reason: "journalMissing" });
              continue;
            }
            // Live payloads must match their entity schema before they are
            // written; a malformed one fails the whole push loudly.
            if (item.deleted !== true) {
              const parsed = isConfig
                ? journalConfigSchema.safeParse(item.data)
                : dayRecordSchema.safeParse(item.data);
              if (!parsed.success) {
                throw new TRPCError({
                  code: "BAD_REQUEST",
                  message: `Invalid payload for ${item.path}: ${parsed.error.message}`,
                });
              }
            }
            const outcome = await storage.applyRemote(ctx.user.sub, item.path, item);
            results.push({
              path: item.path,
              applied: outcome.applied,
              currentUpdatedAt: outcome.currentUpdatedAt,
              currentDeleted: outcome.currentDeleted,
            });
          }
          return { results };
        }),
    }),
  });
}

export interface MePayload {
  id: string;
  username: string | null;
  email: string | null;
  fullName: string | null;
  claims: AuthenticatedUser;
}

// Per-path outcome of a sync.push. `applied:false` either means the server was
// already at least as new (currentUpdatedAt lets the client converge) or that
// the journal had not reached the server yet (reason: journalMissing).
export interface SyncPushResultItem {
  path: string;
  applied: boolean;
  currentUpdatedAt?: number;
  currentDeleted?: boolean;
  reason?: "journalMissing";
}

export type AppRouter = ReturnType<typeof createAppRouter>;