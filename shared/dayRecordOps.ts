import type { DayRecord, FormEntry, QuickFormEntry } from "./types.js";

// Canonical day-record merge logic, shared by the backend router and the
// frontend's offline cache/replay so there is exactly one implementation.
// Entries are merged by id: a daily entry replaces the record's single daily
// slot, while a quick entry replaces the existing entry with the same id or
// appends when that id is new. A retried or replayed write therefore updates
// in place instead of duplicating a quick entry.

// What a write contributes: the daily form has no capture time, while a quick
// entry carries its own.
export type FormEntryWrite =
	| { entryType: "daily"; formEntry: FormEntry }
	| { entryType: "quick"; formEntry: QuickFormEntry };

export function emptyDayRecord(date: string): DayRecord {
	return {
		id: crypto.randomUUID(),
		date,
		// No dailyFormEntry yet: it only exists once the first daily entry is
		// stored (applyFormEntry sets it).
		quickFormEntries: [],
	};
}

export function applyFormEntry(
	base: DayRecord,
	write: FormEntryWrite,
): DayRecord {
	if (write.entryType === "daily") {
		if (base.dailyFormEntry?.id === write.formEntry.id) return base;
		return { ...base, dailyFormEntry: write.formEntry };
	}
	const index = base.quickFormEntries.findIndex(
		(existing) => existing.id === write.formEntry.id,
	);
	if (index === -1) {
		return {
			...base,
			quickFormEntries: [...base.quickFormEntries, write.formEntry],
		};
	}
	const quickFormEntries = [...base.quickFormEntries];
	quickFormEntries[index] = write.formEntry;
	return { ...base, quickFormEntries };
}

// The value of the first submitted field marked `summary`, or null when the
// record has no such field. Submissions are scanned in a stable order: the
// daily form first (if present), then each quick form in the order recorded.
export function recordSummary(record: DayRecord): string | null {
	const entries = [
		...(record.dailyFormEntry ? [record.dailyFormEntry] : []),
		...record.quickFormEntries,
	];
	for (const entry of entries) {
		// Field configuration lives once on the entry snapshot, so resolve each
		// answer's field before checking whether it is the summary.
		const fields = new Map(
			entry.formConfiguration.groups
				.flatMap((group) => group.fields)
				.map((field) => [field.id, field] as const),
		);
		for (const submission of entry.submissions) {
			if (fields.get(submission.fieldId)?.summary === true) {
				// Summaries render as one list line: selected options join into a
				// comma-separated list, everything else stringifies.
				return Array.isArray(submission.value)
					? submission.value.join(", ")
					: String(submission.value);
			}
		}
	}
	return null;
}
