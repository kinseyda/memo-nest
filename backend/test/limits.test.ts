import { describe, expect, it } from "vitest";
import {
	FIELD_NAME_MAX_LENGTH,
	FIELD_VALUE_MAX_LENGTH,
	dayRecordSchema,
	journalConfigSchema,
} from "../../shared/schemas.js";

const journalConfig = (name: string, fieldName = "Mood") => ({
	id: "journal-1",
	name,
	dailyForms: [
		{
			id: "form-1",
			name: "Daily",
			groups: [
				{
					id: "group-1",
					name: "Group",
					fields: [
						{
							id: "field-1",
							name: fieldName,
							label: "Label",
							type: "text",
						},
					],
				},
			],
		},
	],
	quickForms: [],
});

const dayRecord = (value: string | string[] | boolean) => ({
	id: "record-1",
	date: "2026-01-01",
	dailyFormEntries: [
		{
			id: "entry-1",
			formId: "form-1",
			formConfiguration: { id: "form-1", name: "Daily", groups: [] },
			submissions: [{ id: "sub-1", fieldId: "field-1", value }],
		},
	],
	quickFormEntries: [],
});

describe("shared field limits", () => {
	it("accepts a journal name at the limit and rejects one above it", () => {
		expect(
			journalConfigSchema.safeParse(
				journalConfig("a".repeat(FIELD_NAME_MAX_LENGTH)),
			).success,
		).toBe(true);
		expect(
			journalConfigSchema.safeParse(
				journalConfig("a".repeat(FIELD_NAME_MAX_LENGTH + 1)),
			).success,
		).toBe(false);
	});

	it("limits field names and configuration text", () => {
		expect(
			journalConfigSchema.safeParse(
				journalConfig("Journal", "n".repeat(FIELD_NAME_MAX_LENGTH + 1)),
			).success,
		).toBe(false);
	});

	it("accepts a field value at the limit and rejects one above it", () => {
		expect(
			dayRecordSchema.safeParse(dayRecord("v".repeat(FIELD_VALUE_MAX_LENGTH)))
				.success,
		).toBe(true);
		expect(
			dayRecordSchema.safeParse(
				dayRecord("v".repeat(FIELD_VALUE_MAX_LENGTH + 1)),
			).success,
		).toBe(false);
	});

	it("limits each string in an array value", () => {
		expect(
			dayRecordSchema.safeParse(
				dayRecord(["ok", "v".repeat(FIELD_VALUE_MAX_LENGTH + 1)]),
			).success,
		).toBe(false);
	});
});
