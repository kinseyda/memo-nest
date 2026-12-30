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
	DayRecordListItem,
	JournalConfiguration,
	JournalListItem,
} from "./types.js";
import {
	applyFormEntry,
	emptyDayRecord,
	recordSummaryReading,
} from "./dayRecordOps.js";
import type { FileStore } from "./fileStore.js";
import { STORE_CONCURRENCY, mapWithConcurrency } from "./concurrency.js";
import {
	configFileName,
	configPathFor,
	dayRecordPathFor,
	journalPathPattern,
} from "./paths.js";
import {
	dayRecordByIdInputSchema,
	dayRecordListItemSchema,
	dayRecordSchema,
	getDayRecordByIdInputSchema,
	getDayRecordByIdOutputSchema,
	getDayRecordInputSchema,
	greetingOutputSchema,
	journalConfigSchema,
	journalExistsByNameInputSchema,
	journalExistsInputSchema,
	journalExistsOutputSchema,
	listDayRecordsInputSchema,
	journalListItemSchema,
	mePayloadSchema,
	pathOutputSchema,
	storeDayRecordInputSchema,
	storeFormEntryInputSchema,
	storeJournalConfigInputSchema,
	syncManifestSchema,
	syncPullInputSchema,
	syncPullOutputSchema,
	syncPushInputSchema,
	syncPushOutputSchema,
	syncPushResultItemSchema,
	type SyncManifest,
} from "./schemas.js";

export interface RouterDeps {
	storage: FileStore;
}

export function createAppRouter({ storage }: RouterDeps) {
	async function journalExists(
		userId: string,
		journalId: string,
	): Promise<boolean> {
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
		const envelopes = await storage.scanJournalConfigs(userId);
		for (const [path, envelope] of Object.entries(envelopes)) {
			if (!path.endsWith(`/${configFileName}`)) continue;
			const journalId = path.slice(0, -configFileName.length - 1);
			if (journalId === excludeJournalId) continue;
			if (envelope.deleted === true) continue;
			const parsed = journalConfigSchema.safeParse(envelope.data);
			if (parsed.success && parsed.data.name === name) return true;
		}
		return false;
	}

	// Scans day records for the record id, mirroring the "the id is the key"
	// lookup. A caller that knows which journal it is browsing passes journalId
	// and only that journal's files are read; otherwise every journal is scanned.
	// When journalId is provided, the id is extracted from filenames directly
	// ({date}_{id}.json) via scanJournalFileNames, so no payloads are parsed
	// until the one matching record is known.
	async function findDayRecordById(
		userId: string,
		dayRecordId: string,
		journalId?: string,
	): Promise<
		{ path: string; record: DayRecord; journalId: string } | undefined
	> {
		if (journalId !== undefined) {
			const fileEntries = await storage.scanJournalFileNames(
				userId,
				journalId,
			);
			for (const [path, meta] of Object.entries(fileEntries)) {
				if (meta.deleted === true) continue;
				const idMatch = meta.filename.match(/_(.+)\.json$/);
				if (idMatch && idMatch[1] === dayRecordId) {
					const envelope = await storage.get<DayRecord>(
						userId,
						path,
					);
					if (envelope?.data) {
						const parsed = dayRecordSchema.safeParse(envelope.data);
						if (parsed.success) {
							return { path, record: parsed.data, journalId };
						}
					}
				}
			}
			return undefined;
		}
		// journalId not provided: scan all journals' envelopes (slower path).
		const envelopes = await storage.scanEnvelopes(userId);
		for (const [path, envelope] of Object.entries(envelopes)) {
			const match = journalPathPattern.exec(path);
			if (!match || match[2] === configFileName) continue;
			if (envelope.deleted === true) continue;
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
			.output(greetingOutputSchema)
			.query(({ input }) => {
				return { message: `Hello ${input?.name ?? "world"}` };
			}),

		me: protectedProcedure
			.output(mePayloadSchema)
			.query(({ ctx }): MePayload => {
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
			.output(pathOutputSchema)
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
				await storage.put(
					ctx.user.sub,
					configPathFor(input.journalId),
					input.config,
				);
				return { path: configPathFor(input.journalId) };
			}),

		journalExists: protectedProcedure
			.input(journalExistsInputSchema)
			.output(journalExistsOutputSchema)
			.query(async ({ ctx, input }) => ({
				exists: await journalExists(ctx.user.sub, input.journalId),
			})),

		journalExistsByName: protectedProcedure
			.input(journalExistsByNameInputSchema)
			.output(journalExistsOutputSchema)
			.query(async ({ ctx, input }) => ({
				exists: await userHasJournalNamed(ctx.user.sub, input.name),
			})),

		getJournalConfig: protectedProcedure
			.input(journalExistsInputSchema)
			.output(journalConfigSchema)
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

		listJournals: protectedProcedure
			.output(z.array(journalListItemSchema))
			.query(async ({ ctx }): Promise<JournalListItem[]> => {
				// Configs only: listing journals is the first read of a session and
				// must not depend on how many day records the account holds.
				const envelopes = await storage.scanJournalConfigs(ctx.user.sub);
				const journals: JournalListItem[] = [];
				for (const [path, envelope] of Object.entries(envelopes)) {
					if (!path.endsWith(`/${configFileName}`)) continue;
					if (envelope.deleted === true) continue;
					const parsed = journalConfigSchema.safeParse(envelope.data);
					// Project down to id and name: the journals screen renders a
					// card per journal and nothing more, so shipping the form
					// configuration for each one would be pure payload.
					if (parsed.success) {
						journals.push({ id: parsed.data.id, name: parsed.data.name });
					}
				}
				return journals.sort((a, b) => a.name.localeCompare(b.name));
			}),

		deleteJournal: protectedProcedure
			.input(journalExistsInputSchema)
			.output(pathOutputSchema)
			.mutation(async ({ ctx, input }) => {
				if (!(await journalExists(ctx.user.sub, input.journalId))) {
					throw new TRPCError({
						code: "NOT_FOUND",
						message: `Journal ${input.journalId} does not exist`,
					});
				}
				// A journal delete is a delete of every file it holds: the config plus
				// all day records. Tombstones (not removals) so other devices converge.
				// Each tombstone is a read-then-write to bump the revision, so they
				// are issued concurrently — a year of entries is otherwise hundreds
				// of serialized store round trips.
				const prefix = `${input.journalId}/`;
				const manifest = await storage.scan(ctx.user.sub);
				const paths = Object.keys(manifest).filter((path) =>
					path.startsWith(prefix),
				);
				await mapWithConcurrency(paths, STORE_CONCURRENCY, (path) =>
					storage.tombstone(ctx.user.sub, path),
				);
				return { path: configPathFor(input.journalId) };
			}),

		storeDayRecord: protectedProcedure
			.input(storeDayRecordInputSchema)
			.output(pathOutputSchema)
			.mutation(async ({ ctx, input }) => {
				if (!(await journalExists(ctx.user.sub, input.journalId))) {
					throw new TRPCError({
						code: "NOT_FOUND",
						message: `Journal ${input.journalId} has not been created yet; store journal config first`,
					});
				}
				const path = dayRecordPathFor(
					input.journalId,
					input.dayRecord.date,
					input.dayRecord.id,
				);
				await storage.put(ctx.user.sub, path, input.dayRecord);
				return { path };
			}),

		storeFormEntry: protectedProcedure
			.input(storeFormEntryInputSchema)
			.output(dayRecordSchema)
			.mutation(async ({ ctx, input }): Promise<DayRecord> => {
				if (!(await journalExists(ctx.user.sub, input.journalId))) {
					throw new TRPCError({
						code: "NOT_FOUND",
						message: `Journal ${input.journalId} has not been created yet; store journal config first`,
					});
				}
				// Find the file for this date by scanning filenames (the id
				// is embedded in the filename: YYYY-MM-DD_{id}.json).
				const files = await storage.scanJournalEnvelopes(
					ctx.user.sub,
					input.journalId,
				);
				let existingId: string | undefined;
				for (const path of Object.keys(files)) {
					const fileName = path.slice(
						`${input.journalId}/`.length,
					);
					const datePrefix = `${input.date}_`;
					if (fileName.startsWith(datePrefix) && fileName.endsWith(".json")) {
						existingId = fileName.slice(
							datePrefix.length,
							-".json".length,
						);
						break;
					}
				}
				let record: DayRecord;
				if (existingId) {
					const envelope = await storage.get(
						ctx.user.sub,
						`${input.journalId}/${input.date}_${existingId}.json`,
					);
					record =
						envelope && envelope.deleted !== true
							? dayRecordSchema.parse(envelope.data)
							: emptyDayRecord(input.date);
				} else {
					record = emptyDayRecord(input.date);
				}
				const merged = applyFormEntry(record, input);
				const path = dayRecordPathFor(
					input.journalId,
					merged.date,
					merged.id,
				);
				await storage.put(ctx.user.sub, path, merged);
				return merged;
			}),

		getDayRecord: protectedProcedure
			.input(getDayRecordInputSchema)
			.output(dayRecordSchema)
			.query(async ({ ctx, input }): Promise<DayRecord> => {
				// If an id is provided, construct the exact path and read the file
				// directly — no filename scan needed.
				let matchedPath: string | undefined;
				if (input.id !== undefined) {
					matchedPath = dayRecordPathFor(
						input.journalId,
						input.date,
						input.id,
					);
				}
				if (!matchedPath) {
					// Fallback: scan filenames for date prefix.
					const fileEntries = await storage.scanJournalFileNames(
						ctx.user.sub,
						input.journalId,
					);
					for (const [path, meta] of Object.entries(fileEntries)) {
						if (meta.deleted === true) continue;
						if (meta.filename.startsWith(`${input.date}_`)) {
							matchedPath = path;
							break;
						}
					}
				}
				if (!matchedPath) {
					throw new TRPCError({
						code: "NOT_FOUND",
						message: `No day record found for date ${input.date} in journal ${input.journalId}`,
					});
				}
				const envelope = await storage.get(ctx.user.sub, matchedPath);
				if (!envelope || envelope.deleted === true) {
					throw new TRPCError({
						code: "NOT_FOUND",
						message: `No day record found for date ${input.date} in journal ${input.journalId}`,
					});
				}
				const result = dayRecordSchema.parse(envelope.data);
				return result;
			}),

		listDayRecords: protectedProcedure
			.input(listDayRecordsInputSchema)
			.output(z.array(dayRecordListItemSchema))
			.query(async ({ ctx, input }): Promise<DayRecordListItem[]> => {
				// Scoped to the journal being browsed: reading the whole store and
				// filtering would make the list cost proportional to every other
				// journal's entries too. Options present means a paged read: the
				// store returns just the keyset window, and no options is the full
				// scan the detail view and count callers still expect.
				const options = 
					input.cursor === undefined && input.limit === undefined
						? undefined
						: { cursor: input.cursor, limit: input.limit };
				const envelopes = await storage.scanJournalEnvelopes(
					ctx.user.sub,
					input.journalId,
					options,
				);
				const prefix = `${input.journalId}/`;
				const results: DayRecordListItem[] = [];
				for (const [path, envelope] of Object.entries(envelopes)) {
					if (
						!path.endsWith(".json") ||
						path.endsWith(`/${configFileName}`)
					) {
						continue;
					}
					if (envelope.deleted === true) continue;
					const parsed = dayRecordSchema.safeParse(envelope.data);
					if (parsed.success) {
						const reading = recordSummaryReading(parsed.data);
						results.push({
							fileName: path.slice(prefix.length),
							id: parsed.data.id,
							date: parsed.data.date,
							summary: reading.summary,
							signal: reading.signal,
							dailyCount: parsed.data.dailyFormEntries.length,
							quickCount: parsed.data.quickFormEntries.length,
						});
					}
				}
				// Paged reads come back newest-first so the entries view shows the
				// latest days immediately and streams older ones in behind; the
				// full scan keeps oldest-first for callers that count or find
				// neighbours in it.
				const direction = options === undefined ? 1 : -1;
				results.sort(
					(a, b) => direction * a.fileName.localeCompare(b.fileName),
				);
				return results;
			}),

		getDayRecordById: protectedProcedure
			.input(getDayRecordByIdInputSchema)
			.output(getDayRecordByIdOutputSchema)
			.query(
				async ({
					ctx,
					input,
				}): Promise<{ record: DayRecord; journal: JournalConfiguration }> => {
					// Scoped to input.journalId when the caller knows it, so browsing
					// a journal does not read every other journal's day records.
					const found = await findDayRecordById(
						ctx.user.sub,
						input.dayRecordId,
						input.journalId,
					);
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
			.input(dayRecordByIdInputSchema)
			.output(pathOutputSchema)
			.mutation(async ({ ctx, input }) => {
				const found = await findDayRecordById(ctx.user.sub, input.dayRecordId);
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
			manifest: protectedProcedure
				.output(syncManifestSchema)
				.query(async ({ ctx }): Promise<SyncManifest> =>
					storage.scan(ctx.user.sub),
				),

			pull: protectedProcedure
				.input(syncPullInputSchema)
				.output(syncPullOutputSchema)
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
				.output(syncPushOutputSchema)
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
							results.push({
								path: item.path,
								applied: false,
								reason: "journalMissing",
							});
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
						const outcome = await storage.applyRemote(
							ctx.user.sub,
							item.path,
							item,
						);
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

// Per-path outcome of a sync.push; see syncPushResultItemSchema in schemas.ts.
export type SyncPushResultItem = z.infer<typeof syncPushResultItemSchema>;

export type AppRouter = ReturnType<typeof createAppRouter>;
