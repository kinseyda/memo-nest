import { optionAnswers, scaleAnswers } from "./answerSet.js";
import { FieldType, FormConfiguration, JournalConfiguration } from "./types.js";
import { DEFAULT_DAILY_RESET_TIME } from "./time.js";
import { randomUUID } from "./uuid.js";

export function createDefaultDayformConfiguration(): FormConfiguration {
	return {
		id: randomUUID(),
		name: "Daily Reflection",
		icon: "sun",
		groups: [
			{
				id: randomUUID(),
				name: "Daily Reflection",
				fields: [
					{
						id: randomUUID(),
						name: "Mood",
						label: "Mood",
						summary: true,
						type: FieldType.Mood,
						...scaleAnswers(),
					},
					{
						id: randomUUID(),
						name: "Energy Level",
						label: "Energy Level",
						summary: false,
						type: FieldType.Mood,
						...scaleAnswers(),
					},
					{
						id: randomUUID(),
						name: "Stress Level",
						label: "Stress Level",
						summary: false,
						type: FieldType.Mood,
						...scaleAnswers(),
					},
					{
						id: randomUUID(),
						name: "Hours of Sleep",
						label: "Hours of Sleep",
						summary: false,
						type: FieldType.Number,
					},
					{
						id: randomUUID(),
						name: "Worked Out",
						label: "Worked Out",
						summary: false,
						type: FieldType.Boolean,
					},
					{
						id: randomUUID(),
						name: "Water Intake",
						label: "Water Intake",
						summary: false,
						type: FieldType.Multiselect,
						...optionAnswers(["Less than 1L", "1–2L", "More than 2L"]),
					},
					{
						id: randomUUID(),
						name: "Meals Eaten",
						label: "Meals Eaten",
						summary: false,
						type: FieldType.Multiselect,
						...optionAnswers(["Breakfast", "Lunch", "Dinner", "Snacks"]),
					},
					{
						id: randomUUID(),
						name: "Highlights of the Day",
						label: "Highlights of the Day",
						summary: false,
						type: FieldType.Text,
					},
					{
						id: randomUUID(),
						name: "Notes",
						label: "Notes",
						summary: false,
						type: FieldType.Text,
					},
				],
			},
		],
	};
}

export function createDefaultQuickformConfiguration(): FormConfiguration {
	return {
		id: randomUUID(),
		name: "Quick Entry",
		icon: "zap",
		groups: [
			{
				id: randomUUID(),
				name: "Quick Entry",
				fields: [
					{
						id: randomUUID(),
						name: "Mood",
						label: "Mood",
						summary: true,
						type: FieldType.Mood,
						...scaleAnswers(),
					},
					{
						id: randomUUID(),
						name: "What's on Your Mind",
						label: "What's on Your Mind",
						summary: false,
						type: FieldType.Text,
					},
					{
						id: randomUUID(),
						name: "Grateful For",
						label: "Grateful For",
						summary: false,
						type: FieldType.Text,
					},
					{
						id: randomUUID(),
						name: "Tags",
						label: "Tags",
						summary: false,
						type: FieldType.Multiselect,
						...optionAnswers(["Work", "Health", "Family", "Friends", "Ideas"]),
					},
				],
			},
		],
	};
}

export function createDefaultJournal(): JournalConfiguration {
	return {
		id: randomUUID(),
		name: "Default Journal",
		dailyResetTime: DEFAULT_DAILY_RESET_TIME,
		dailyForms: [createDefaultDayformConfiguration()],
		quickForms: [createDefaultQuickformConfiguration()],
	};
}