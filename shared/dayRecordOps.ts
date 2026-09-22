import type { DayRecord, FormEntry } from "./types.js";

// Canonical day-record merge logic, shared by the backend router and the
// frontend's offline cache/replay so there is exactly one implementation.
// Applying an entry whose id is already present is a no-op, which makes
// storeFormEntry idempotent: a retried or replayed write can never duplicate a
// quick entry.

export function emptyDayRecord(date: string): DayRecord {
  return {
    id: crypto.randomUUID(),
    date,
    dailyFormEntry: {
      id: crypto.randomUUID(),
      formId: "",
      fieldValues: [],
    },
    quickFormEntries: [],
  };
}

export function applyFormEntry(
  base: DayRecord,
  entry: FormEntry,
  entryType: "daily" | "quick",
): DayRecord {
  if (entryType === "daily") {
    if (base.dailyFormEntry.id === entry.id) return base;
    return { ...base, dailyFormEntry: entry };
  }
  if (base.quickFormEntries.some((existing) => existing.id === entry.id)) {
    return base;
  }
  return { ...base, quickFormEntries: [...base.quickFormEntries, entry] };
}

// The value of the first submitted field marked `summary`, or null when the
// record has no such field. Submissions are scanned in a stable order: the
// daily form first, then each quick form in the order it was recorded.
export function recordSummary(record: DayRecord): string | null {
  const entries = [record.dailyFormEntry, ...record.quickFormEntries];
  for (const entry of entries) {
    for (const fieldValue of entry.fieldValues) {
      if (fieldValue.fieldConfig.summary === true) {
        return fieldValue.value;
      }
    }
  }
  return null;
}
