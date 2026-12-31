import { z } from "zod";
import { FieldType, DayRecordListItem, JournalListItem } from "./types.js";
import { journalFileNamePattern, journalIdPattern } from "./paths.js";
import { dailyResetTimePattern, timeOfDayPattern } from "./time.js";
import type { ScanEntry } from "./fileStore.js";

// Shared limits for configuration text (names, labels, ids, options, units)
// and submitted field values. Zod's .max() counts characters.
export const FIELD_NAME_MAX_LENGTH = 1024;
export const FIELD_VALUE_MAX_LENGTH = 51200;

const limitedTextSchema = z.string().max(FIELD_NAME_MAX_LENGTH);
const limitedValueSchema = z.string().max(FIELD_VALUE_MAX_LENGTH);

// Journal ids are embedded in the FileStore's logical paths, so they may only
// contain path-safe characters. The grammar comes from paths.ts — both the
// storage contract and the wire schemas share the one definition.
export const journalIdSchema = z
	.string()
	.regex(
		new RegExp(`^${journalIdPattern}$`),
		"journalId must be 1-64 letters, digits, _ or -",
	);

// The only paths the store accepts: a journal's config or a date-keyed record.
// Reused by the sync procedures so nothing outside this shape ever touches disk.
export const journalPathSchema = z
	.string()
	.regex(
		new RegExp(`^(${journalIdPattern})\/(${journalFileNamePattern})$`),
		"invalid journal path",
	);

const textFieldSchema = z.object({
	id: limitedTextSchema,
	name: limitedTextSchema,
	label: limitedTextSchema,
	summary: z.boolean().default(false),
	type: z.literal(FieldType.Text),
});

const numberFieldSchema = z.object({
	id: limitedTextSchema,
	name: limitedTextSchema,
	label: limitedTextSchema,
	summary: z.boolean().default(false),
	type: z.literal(FieldType.Number),
});

const booleanFieldSchema = z.object({
	id: limitedTextSchema,
	name: limitedTextSchema,
	label: limitedTextSchema,
	summary: z.boolean().default(false),
	type: z.literal(FieldType.Boolean),
});

// A stored field carries its answer set (shared/types.ts) as one flat property:
// an option list for the selection types, or a rating scale for mood. Both
// halves are declared once here so the field schemas cannot describe the same
// concept differently.
const answerOptionsSchema = z.array(limitedTextSchema);
const answerScaleSchema = z.number().int().positive();

const multiselectFieldSchema = z.object({
	id: limitedTextSchema,
	name: limitedTextSchema,
	label: limitedTextSchema,
	summary: z.boolean().default(false),
	type: z.literal(FieldType.Multiselect),
	options: answerOptionsSchema,
});

const moodFieldSchema = z.object({
	id: limitedTextSchema,
	name: limitedTextSchema,
	label: limitedTextSchema,
	summary: z.boolean().default(false),
	type: z.literal(FieldType.Mood),
	max: answerScaleSchema,
});

const pillBoxFieldSchema = z.object({
	id: limitedTextSchema,
	name: limitedTextSchema,
	label: limitedTextSchema,
	summary: z.boolean().default(false),
	type: z.literal(FieldType.PillBox),
	options: answerOptionsSchema,
});

// One capsule holds the medication's name with the dose it logs: the starting
// dose may be zero, and the step is what one press of the stepper moves, so it
// must be at least one. The unit is free text ("mg", "ml", "tablet"), so one
// capsule never has to borrow another's unit.
const medicationDoseSchema = z.object({
	name: limitedTextSchema,
	startDose: z.number().int().nonnegative(),
	doseStep: z.number().int().positive(),
	unit: limitedTextSchema,
});

const medicationFieldSchema = z.object({
	id: limitedTextSchema,
	name: limitedTextSchema,
	label: limitedTextSchema,
	summary: z.boolean().default(false),
	type: z.literal(FieldType.Medication),
	medications: z.array(medicationDoseSchema),
});

const markdownFieldSchema = z.object({
	id: limitedTextSchema,
	name: limitedTextSchema,
	label: limitedTextSchema,
	summary: z.boolean().default(false),
	type: z.literal(FieldType.Markdown),
});

// Every weather sub-field is present in a stored configuration: missing ones
// fall back to their defaults from shared/weather.ts so older drafts stay
// readable. Units stay free strings here; the configurator and serializer
// narrow them to the sub-field's defined options.
const weatherSubFieldSchema = z.object({
	enabled: z.boolean(),
	unit: limitedTextSchema,
});

const weatherFieldSchema = z.object({
	id: limitedTextSchema,
	name: limitedTextSchema,
	label: limitedTextSchema,
	summary: z.boolean().default(false),
	type: z.literal(FieldType.Weather),
	mode: z.enum(["manual", "api"]).default("manual"),
	subFields: z.object({
		temperature: weatherSubFieldSchema.default({ enabled: true, unit: "c" }),
		feelsLike: weatherSubFieldSchema.default({ enabled: false, unit: "c" }),
		conditions: weatherSubFieldSchema.default({ enabled: true, unit: "" }),
		humidity: weatherSubFieldSchema.default({ enabled: true, unit: "%" }),
		wind: weatherSubFieldSchema.default({ enabled: true, unit: "kmh" }),
		pressure: weatherSubFieldSchema.default({ enabled: true, unit: "hpa" }),
		precipitation: weatherSubFieldSchema.default({
			enabled: false,
			unit: "mm",
		}),
	}),
});

const formFieldConfigurationSchema = z.discriminatedUnion("type", [
	textFieldSchema,
	numberFieldSchema,
	booleanFieldSchema,
	multiselectFieldSchema,
	moodFieldSchema,
	pillBoxFieldSchema,
	medicationFieldSchema,
	markdownFieldSchema,
	weatherFieldSchema,
]);

const fieldGroupSchema = z.object({
	id: limitedTextSchema,
	name: limitedTextSchema,
	fields: z.array(formFieldConfigurationSchema),
});

const formConfigurationSchema = z.object({
	id: limitedTextSchema,
	name: limitedTextSchema.min(1, "form name must not be empty"),
	icon: limitedTextSchema.optional(),
	groups: z.array(fieldGroupSchema),
});

const dailyResetTimeSchema = z
	.string()
	.regex(
		new RegExp(`^${dailyResetTimePattern}$`),
		"daily reset time must be HH:mm",
	);

export const journalConfigSchema = z.object({
	id: limitedTextSchema,
	name: limitedTextSchema.min(1, "name must not be empty"),
	dailyResetTime: dailyResetTimeSchema.optional(),
	dailyForms: z.array(formConfigurationSchema),
	quickForms: z.array(formConfigurationSchema),
});

const fieldSubmissionSchema = z.object({
	id: limitedTextSchema,
	fieldId: limitedTextSchema,
	value: z.union([
		limitedValueSchema,
		z.boolean(),
		z.array(limitedValueSchema),
	]),
});

export const formEntrySchema = z.object({
	id: limitedTextSchema,
	formId: limitedTextSchema,
	formConfiguration: formConfigurationSchema,
	submissions: z.array(fieldSubmissionSchema),
});

const timeOfDaySchema = z
	.string()
	.regex(new RegExp(`^${timeOfDayPattern}$`), "time must be HH:mm:ss");

// A quick entry carries the local clock time it was captured at; second
// precision, with the day record's date supplying the calendar day.
export const quickFormEntrySchema = formEntrySchema.extend({
	time: timeOfDaySchema,
});

export const dayRecordSchema = z.object({
	id: limitedTextSchema,
	date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
	dailyFormEntries: z.array(formEntrySchema),
	quickFormEntries: z.array(quickFormEntrySchema),
});

// Day record ids are unique across the account, so a lookup that does not know
// which journal holds the record can still find it by scanning. Kept separate
// from getDayRecordByIdInputSchema, which can scope the search.
export const dayRecordByIdInputSchema = z.object({
	dayRecordId: limitedTextSchema,
});

export const journalExistsInputSchema = z.object({
	journalId: journalIdSchema,
});

// The paged entry list. `cursor` is the fileName of the last row the caller
// already holds (keyset continuation) and `limit` caps how many live records
// come back; both optional so the detail view and the per-journal counts keep
// reading the whole list in one call.
export const listDayRecordsInputSchema = z.object({
	journalId: journalIdSchema,
	cursor: limitedTextSchema.optional(),
	limit: z.number().int().positive().max(500).optional(),
});

export const journalExistsByNameInputSchema = z.object({
	name: limitedTextSchema.min(1, "name must not be empty"),
});

const formEntryTargetSchema = z.object({
	journalId: journalIdSchema,
	date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
});

export const storeFormEntryInputSchema = z.discriminatedUnion("entryType", [
	formEntryTargetSchema.extend({
		entryType: z.literal("daily"),
		formEntry: formEntrySchema,
	}),
	formEntryTargetSchema.extend({
		entryType: z.literal("quick"),
		formEntry: quickFormEntrySchema,
	}),
]);

export const storeDayRecordInputSchema = z.object({
	journalId: journalIdSchema,
	dayRecord: dayRecordSchema,
});

export const getDayRecordInputSchema = z.object({
	journalId: journalIdSchema,
	date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
	id: limitedTextSchema.optional(),
});

export const storeJournalConfigInputSchema = z.object({
	journalId: journalIdSchema,
	config: journalConfigSchema,
});

// The on-disk storage format: an entity plus the revision/tombstone state used
// for sync. The optional `data` payload is validated with the entity schema
// (journalConfigSchema / dayRecordSchema) by whichever procedure uses it.
export const envelopeSchema = z.object({
	updatedAt: z.number().int().positive(),
	deleted: z.boolean().optional(),
	data: z.unknown().optional(),
});

// Output schemas for the tRPC procedures. These are runtime validators as well
// as the source of truth for the generated OpenAPI spec, so every procedure
// advertises its response shape through `.output(...)`.

export const greetingOutputSchema = z.object({
	message: z.string(),
});

// The claims payload the auth layer attaches to protected procedures. The
// catchall keeps the spec honest about the unknown SuperTokens claim surface.
export const authenticatedUserSchema = z
	.object({
		sub: z.string(),
		username: z.string().optional(),
		email: z.string().optional(),
		email_verified: z.boolean().optional(),
		name: z.string().optional(),
	})
	.catchall(z.unknown());

export type AuthenticatedUser = z.infer<typeof authenticatedUserSchema>;

export const mePayloadSchema = z.object({
	id: z.string(),
	username: z.string().nullable(),
	email: z.string().nullable(),
	fullName: z.string().nullable(),
	claims: authenticatedUserSchema,
});

export const pathOutputSchema = z.object({
	path: z.string(),
});

export const journalExistsOutputSchema = z.object({
	exists: z.boolean(),
});

// What the journals list needs to render a row. Deliberately not
// journalConfigSchema: both journals screens only ever read the id and the name,
// and a full config carries every form group and field definition with it. The
// ZodType annotation ties this runtime schema to that one interface so they
// cannot drift apart.
export const journalListItemSchema: z.ZodType<JournalListItem> = z.object({
	id: z.string(),
	name: z.string(),
});

export const entrySignalSchema = z.object({
	value: z.number(),
	max: z.number().int().positive(),
});

export const dayRecordListItemSchema: z.ZodType<DayRecordListItem> = z.object({
	fileName: z.string(),
	id: z.string(),
	date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
	summary: z.string().nullable(),
	signal: entrySignalSchema.nullable(),
	dailyCount: z.number().int().nonnegative(),
	quickCount: z.number().int().nonnegative(),
});

// The journal a record id belongs to. Day record ids are unique across the
// account, but the caller always knows which journal it is browsing, so naming
// it lets the lookup skip every other journal's files.
export const getDayRecordByIdInputSchema = z.object({
	dayRecordId: limitedTextSchema,
	journalId: journalIdSchema.optional(),
});

export const getDayRecordByIdOutputSchema = z.object({
	record: dayRecordSchema,
	journal: journalConfigSchema,
});

// A device's derived per-path sync state, sent/loaded as a plain record keyed
// by logical journal path. The shape is the storage contract's ScanEntry; the
// ZodType annotation ties this runtime schema to that one interface so they
// cannot drift apart.
export const scanEntrySchema: z.ZodType<ScanEntry> = z.object({
	updatedAt: z.number().int().positive(),
	deleted: z.boolean().optional(),
});

export type { ScanEntry };

export const syncManifestSchema = z.record(z.string(), scanEntrySchema);

export type SyncManifest = z.infer<typeof syncManifestSchema>;

export const syncPullInputSchema = z
	.object({
		remoteManifest: syncManifestSchema,
	})
	.optional();

export type SyncPullInput = z.infer<typeof syncPullInputSchema>;

// One pushed envelope plus the path it lives at. `data` stays unvalidated at
// the schema level; the sync procedure validates it with the matching entity
// schema (journalConfigSchema / dayRecordSchema) before writing.
export const syncEnvelopeSchema = envelopeSchema.extend({
	path: journalPathSchema,
});

export type SyncEnvelope = z.infer<typeof syncEnvelopeSchema>;

export const syncPushInputSchema = z.object({
	items: z.array(syncEnvelopeSchema).min(1).max(1000),
});

export type SyncPushInput = z.infer<typeof syncPushInputSchema>;

// Per-path outcome of a sync.push. `applied:false` either means the server was
// already at least as new (currentUpdatedAt lets the client converge) or that
// the journal had not reached the server yet (reason: journalMissing).
export const syncPushResultItemSchema = z.object({
	path: journalPathSchema,
	applied: z.boolean(),
	currentUpdatedAt: z.number().int().positive().optional(),
	currentDeleted: z.boolean().optional(),
	reason: z.literal("journalMissing").optional(),
});

export const syncPullOutputSchema = z.object({
	items: z.array(syncEnvelopeSchema),
});

export const syncPushOutputSchema = z.object({
	results: z.array(syncPushResultItemSchema),
});
