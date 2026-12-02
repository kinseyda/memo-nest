import { optionAnswers, scaleAnswers } from "./answerSet.js";
import { FieldType, FormConfiguration, JournalConfiguration } from "./types.js";

export function createDefaultDayformConfiguration(): FormConfiguration {
	return {
		id: crypto.randomUUID(),
		name: "Daily Reflection",
		icon: "sunrise",
		groups: [
			{
				id: crypto.randomUUID(),
				name: "Daily Reflection",
				fields: [
					{
						id: crypto.randomUUID(),
						name: "Mood",
						label: "Mood",
						summary: true,
						type: FieldType.Mood,
						...scaleAnswers(),
					},
					{
						id: crypto.randomUUID(),
						name: "Energy Level",
						label: "Energy Level",
						summary: false,
						type: FieldType.Mood,
						...scaleAnswers(),
					},
					{
						id: crypto.randomUUID(),
						name: "Stress Level",
						label: "Stress Level",
						summary: false,
						type: FieldType.Mood,
						...scaleAnswers(),
					},
					{
						id: crypto.randomUUID(),
						name: "Hours of Sleep",
						label: "Hours of Sleep",
						summary: false,
						type: FieldType.Number,
					},
					{
						id: crypto.randomUUID(),
						name: "Worked Out",
						label: "Worked Out",
						summary: false,
						type: FieldType.Boolean,
					},
					{
						id: crypto.randomUUID(),
						name: "Water Intake",
						label: "Water Intake",
						summary: false,
						type: FieldType.Multiselect,
						...optionAnswers(["Less than 1L", "1–2L", "More than 2L"]),
					},
					{
						id: crypto.randomUUID(),
						name: "Meals Eaten",
						label: "Meals Eaten",
						summary: false,
						type: FieldType.Multiselect,
						...optionAnswers(["Breakfast", "Lunch", "Dinner", "Snacks"]),
					},
					{
						id: crypto.randomUUID(),
						name: "Highlights of the Day",
						label: "Highlights of the Day",
						summary: false,
						type: FieldType.Text,
					},
					{
						id: crypto.randomUUID(),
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
		id: crypto.randomUUID(),
		name: "Quick Entry",
		icon: "zap",
		groups: [
			{
				id: crypto.randomUUID(),
				name: "Quick Entry",
				fields: [
					{
						id: crypto.randomUUID(),
						name: "Mood",
						label: "Mood",
						summary: true,
						type: FieldType.Mood,
						...scaleAnswers(),
					},
					{
						id: crypto.randomUUID(),
						name: "What's on Your Mind",
						label: "What's on Your Mind",
						summary: false,
						type: FieldType.Text,
					},
					{
						id: crypto.randomUUID(),
						name: "Grateful For",
						label: "Grateful For",
						summary: false,
						type: FieldType.Text,
					},
					{
						id: crypto.randomUUID(),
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
		id: crypto.randomUUID(),
		name: "Default Journal",
		dailyForms: [createDefaultDayformConfiguration()],
		quickForms: [createDefaultQuickformConfiguration()],
	};
}