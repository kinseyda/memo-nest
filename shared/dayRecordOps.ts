import { FieldType } from "./types.js";
import type { DayRecord, FormEntry, QuickFormEntry } from "./types.js";
import { weatherSummary } from "./weather.js";
import { randomUUID } from "./uuid.js";

// Canonical day-record merge logic, shared by the backend router and the
// frontend's offline cache/replay so there is exactly one implementation.
// Daily entries are keyed by form id: a write replaces the entry for its form,
// or appends when that form has not been filled yet. Quick entries are merged
// by entry id, so an edit updates in place while a new capture appends. A
// retried or replayed write therefore updates in place instead of duplicating
// an entry.

// What a write contributes: the daily form has no capture time, while a quick
// entry carries its own.
export type FormEntryWrite =
	| { entryType: "daily"; formEntry: FormEntry }
	| { entryType: "quick"; formEntry: QuickFormEntry };

export function emptyDayRecord(date: string): DayRecord {
	return {
		id: randomUUID(),
		date,
		// No daily entries yet: they only exist once a form is filled in.
		dailyFormEntries: [],
		quickFormEntries: [],
	};
}

export function applyFormEntry(
	base: DayRecord,
	write: FormEntryWrite,
): DayRecord {
	if (write.entryType === "daily") {
		const index = base.dailyFormEntries.findIndex(
			(existing) => existing.formId === write.formEntry.formId,
		);
		if (index === -1) {
			return {
				...base,
				dailyFormEntries: [...base.dailyFormEntries, write.formEntry],
			};
		}
		if (base.dailyFormEntries[index].id === write.formEntry.id) return base;
		const dailyFormEntries = [...base.dailyFormEntries];
		dailyFormEntries[index] = write.formEntry;
		return { ...base, dailyFormEntries };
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

// The list-row reading of a record: the text of the first submitted field
// marked `summary`, plus the tile signal of that same field when it carries
// a rating scale.
export interface RecordSummary {
	summary: string | null;
	signal: { value: number; max: number } | null;
}

// Submissions are scanned in a stable order: each daily form in the order
// recorded, then each quick form. The reading comes from the entry's own
// snapshot, so the signal follows the form the entry answered.
export function recordSummaryReading(record: DayRecord): RecordSummary {
	const entries = [...record.dailyFormEntries, ...record.quickFormEntries];
	for (const entry of entries) {
		// Field configuration lives once on the entry snapshot, so resolve each
		// answer's field before checking whether it is the summary.
		const fields = new Map(
			entry.formConfiguration.groups
				.flatMap((group) => group.fields)
				.map((field) => [field.id, field] as const),
		);
		for (const submission of entry.submissions) {
			const field = fields.get(submission.fieldId);
			if (field?.summary !== true) continue;
			return {
				// Summaries render as one list line: selected options join into a
				// comma-separated list, weather settings read as their labelled
				// values, everything else stringifies.
				summary:
					field.type === FieldType.Weather
						? weatherSummary(field, submission.value)
						: Array.isArray(submission.value)
							? submission.value.join(", ")
							: String(submission.value),
				// The numeric reading is resolved here so tiles consume it
				// directly instead of re-parsing the summary text. Only
				// scaled fields produce one; anything unparseable carries
				// no signal, matching an unanswered field.
				signal:
					field.type === FieldType.Mood &&
					typeof submission.value === "string"
						? toSignal(submission.value, field.max)
						: null,
			};
		}
	}
	return { summary: null, signal: null };
}

// Parses a stored rating against its scale, clamped into range. Blank or
// non-numeric answers carry no signal.
function toSignal(value: string, max: number): { value: number; max: number } | null {
	const text = value.trim();
	if (text === "") return null;
	const parsed = Number(text);
	if (!Number.isFinite(parsed)) return null;
	return { value: Math.min(Math.max(1, parsed), max), max };
}

export function recordSummary(record: DayRecord): string | null {
	return recordSummaryReading(record).summary;
}
