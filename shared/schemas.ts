import { z } from "zod";
import { FieldType } from "./types.js";

// Journal ids are embedded in the FileStore's logical paths, so they may only
// contain path-safe characters.
export const journalIdSchema = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,64}$/, "journalId must be 1-64 letters, digits, _ or -");

// The only paths the store accepts: a journal's config or a date-keyed record.
// Reused by the sync procedures so nothing outside this shape ever touches disk.
export const journalPathSchema = z
  .string()
  .regex(
    /^[a-zA-Z0-9_-]{1,64}\/(config\.json|\d{4}-\d{2}-\d{2}\.json)$/,
    "invalid journal path",
  );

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

export const journalConfigSchema = z.object({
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

export const formEntrySchema = z.object({
  id: z.string(),
  formId: z.string(),
  fieldValues: z.array(fieldValueSchema),
});

export const dayRecordSchema = z.object({
  id: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
  dailyFormEntry: formEntrySchema,
  quickFormEntries: z.array(formEntrySchema),
});

export const dayRecordByIdInputSchema = z.object({
  dayRecordId: z.string(),
});

export const deleteDayRecordInputSchema = z.object({
  dayRecordId: z.string(),
});

export const journalExistsInputSchema = z.object({
  journalId: journalIdSchema,
});

export const journalExistsByNameInputSchema = z.object({
  name: z.string().min(1, "name must not be empty"),
});

export const storeFormEntryInputSchema = z.object({
  journalId: journalIdSchema,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
  formEntry: formEntrySchema,
  entryType: z.enum(["daily", "quick"]),
});

export const storeDayRecordInputSchema = z.object({
  journalId: journalIdSchema,
  dayRecord: dayRecordSchema,
});

export const getDayRecordInputSchema = z.object({
  journalId: journalIdSchema,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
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

export type EnvelopeInput = z.infer<typeof envelopeSchema>;

// A device's derived per-path sync state, mirroring ScanEntry from the storage
// contract. sent/loaded as a plain record keyed by logical journal path.
export const scanEntrySchema = z.object({
  updatedAt: z.number().int().positive(),
  deleted: z.boolean().optional(),
});

export const syncManifestSchema = z.record(z.string(), scanEntrySchema);

export type SyncManifest = z.infer<typeof syncManifestSchema>;
export type ScanEntry = z.infer<typeof scanEntrySchema>;

export const syncPullInputSchema = z
  .object({
    remoteManifest: syncManifestSchema,
  })
  .optional();

export type SyncPullInput = z.infer<typeof syncPullInputSchema>;

// One pushed envelope plus the path it lives at. `data` stays unvalidated at
// the schema level; the sync procedure validates it with the matching entity
// schema (journalConfigSchema / dayRecordSchema) before writing.
export const syncItemSchema = envelopeSchema.extend({
  path: journalPathSchema,
});

export type SyncItem = z.infer<typeof syncItemSchema>;

export const syncPushInputSchema = z.object({
  items: z.array(syncItemSchema).min(1).max(1000),
});

export type SyncPushInput = z.infer<typeof syncPushInputSchema>;