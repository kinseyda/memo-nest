import * as repository from "@/lib/repository";
import { snapshotFormConfiguration } from "@/lib/formConfig";
import { FieldType } from "@shared/types";
import { formatTimeOfDay } from "@shared/time";
import { randomUUID } from "@shared/uuid";
import {
	WEATHER_SUB_FIELDS,
	serializeWeatherReading,
} from "@shared/weather";
import type {
	FormEntry,
	FormFieldConfiguration,
	FormConfiguration,
	JournalConfiguration,
} from "@shared/types";

// Debug-only seeding: fills a journal with a year of plausible entries so the
// UI (list, detail, data) has something to render during development. Dates
// that already have an entry are left untouched so re-seeding never duplicates
// or clobbers real work.

// How many days to backfill, today included.
const SEED_DAYS = 365;

function randomIntInclusive(min: number, max: number): number {
	return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(values: readonly string[]): string {
	return values[Math.floor(Math.random() * values.length)];
}

// Unbiased per-option coin flips; always keeps at least one option so a
// multi-select field never renders empty.
function randomSubset(options: string[]): string[] {
	const subset = options.filter(() => Math.random() < 0.5);
	return subset.length > 0 ? subset : [pick(options)];
}

// Generic journal-ish sentences that fit most free-text fields. Specific
// enough to scan as real entries, generic enough to survive any field label.
const SENTENCES = [
	"Went for a long walk in the park.",
	"Finished a big piece of work today.",
	"Cooked a new recipe for dinner.",
	"Caught up with an old friend on the phone.",
	"Read a few chapters of a good book.",
	"Had a calm, productive morning.",
	"Slept better than usual last night.",
	"Feeling tired but satisfied with the day.",
	"Planning something fun for the weekend.",
	"Watched a movie and relaxed in the evening.",
];

function randomFieldValue(
	field: FormFieldConfiguration,
): string | boolean | string[] {
	switch (field.type) {
		case FieldType.Boolean:
			return Math.random() < 0.5;
		case FieldType.Multiselect:
		case FieldType.PillBox:
			return randomSubset(field.options);
		case FieldType.Mood:
			return String(randomIntInclusive(1, Math.max(2, field.max)));
		case FieldType.Medication: {
			// The answer is a list of readable entries, each built the way the
			// field writes it from a capsule's own starting dose; a list with no
			// medications has nothing to log. Most days log one medication, some
			// log two.
			if (field.medications.length === 0) return [];
			const picked = field.medications.filter(() => Math.random() < 0.5);
			const chosen =
				picked.length > 0
					? picked
					: [
							field.medications[
								randomIntInclusive(0, field.medications.length - 1)
							],
						];
			return chosen.map((medication) =>
				`${medication.name} ${medication.startDose} ${medication.unit}`
					.replace(/\s+/g, " ")
					.trim(),
			);
		}
		case FieldType.Markdown:
			// Markdown seed values lean on formatting that has no plain-text
			// equivalent, so they get their own shapes rather than a sentence.
			return [
				"## Highlights\n\n- " + pick(SENTENCES) + "\n- " + pick(SENTENCES),
				`**${pick(SENTENCES)}**\n\n> ${pick(SENTENCES)}`,
				"### Notes\n\n" +
					pick(SENTENCES) +
					"\n\nSome `inline code` and a [link](https://example.com).",
			][randomIntInclusive(0, 2)];
		case FieldType.Weather: {
			const reading: Record<string, string> = {};
			for (const definition of WEATHER_SUB_FIELDS) {
				if (!field.subFields[definition.key]?.enabled) continue;
				switch (definition.key) {
					case "conditions":
						reading.conditions = pick([
							"Clear",
							"Partly cloudy",
							"Overcast",
							"Light rain",
						]);
						break;
					case "temperature":
					case "feelsLike":
						reading[definition.key] = String(randomIntInclusive(-10, 32));
						break;
					case "humidity":
						reading.humidity = String(randomIntInclusive(30, 90));
						break;
					case "wind":
						reading.wind = String(randomIntInclusive(0, 40));
						break;
					case "pressure":
						reading.pressure = String(randomIntInclusive(980, 1040));
						break;
					case "precipitation":
						reading.precipitation = String(randomIntInclusive(0, 10));
						break;
				}
			}
			return serializeWeatherReading(reading);
		}
		case FieldType.Number:
			// Sleep-hours is the only number field in the default journal, so
			// give it a believable range (with halves); everything else gets a
			// generic magnitude.
			if (/sleep/i.test(field.label)) {
				const hours = randomIntInclusive(4, 9);
				return String(Math.random() < 0.5 ? hours : hours + 0.5);
			}
			return String(randomIntInclusive(0, 99));
		default:
			return pick(SENTENCES);
	}
}

function buildEntry(form: FormConfiguration): FormEntry {
	const submissions = form.groups
		.flatMap((group) => group.fields)
		.map((field) => ({
			id: randomUUID(),
			fieldId: field.id,
			value: randomFieldValue(field),
		}));
	return {
		id: randomUUID(),
		formId: form.id,
		formConfiguration: snapshotFormConfiguration(form),
		submissions,
	};
}

function randomTimeOfDay(): string {
	const at = new Date();
	at.setHours(
		randomIntInclusive(0, 23),
		randomIntInclusive(0, 59),
		randomIntInclusive(0, 59),
		0,
	);
	return formatTimeOfDay(at);
}

function dateStringDaysAgo(days: number): string {
	const date = new Date();
	date.setDate(date.getDate() - days);
	const yyyy = date.getFullYear();
	const mm = String(date.getMonth() + 1).padStart(2, "0");
	const dd = String(date.getDate()).padStart(2, "0");
	return `${yyyy}-${mm}-${dd}`;
}

// Seeds the last year of days, today included. Returns the number of days that
// got new entries (days already present in `existingDates` are skipped).
export async function seedJournalDays(
	journalId: string,
	journal: JournalConfiguration,
	existingDates: ReadonlySet<string>,
): Promise<number> {
	let seededDays = 0;
	for (let daysAgo = SEED_DAYS - 1; daysAgo >= 0; daysAgo--) {
		const date = dateStringDaysAgo(daysAgo);
		if (existingDates.has(date)) continue;

		// Every daily form gets its own entry for the day.
		for (const daily of journal.dailyForms) {
			if (daily.groups.some((group) => group.fields.length > 0)) {
				await repository.storeFormEntry({
					journalId,
					date,
					entryType: "daily",
					formEntry: buildEntry(daily),
				});
			}
		}

		// A few random quick captures make the day feel lived-in.
		for (const quick of journal.quickForms) {
			if (!quick.groups.some((group) => group.fields.length > 0)) continue;
			const quickCount = randomIntInclusive(0, 2);
			for (let i = 0; i < quickCount; i++) {
				await repository.storeFormEntry({
					journalId,
					date,
					entryType: "quick",
					formEntry: {
						...buildEntry(quick),
						time: randomTimeOfDay(),
					},
				});
			}
		}

		seededDays++;
	}
	return seededDays;
}
