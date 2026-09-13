import type { DayRecord, FormEntry } from "../../../shared/types";

// Pure day-record helpers shared by the offline write path (repository) and the
// sync replay (sync engine). They mirror the backend's storeFormEntry merge
// semantics so an offline edit lands on the server exactly as an online one.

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

// Applying an entry whose id is already present is a no-op. Replay relies on
// this idempotency to survive a lost response: the server record is fetched,
// merged, and re-pushed, so a retried op can never duplicate a quick entry.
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