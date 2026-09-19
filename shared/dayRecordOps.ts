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
