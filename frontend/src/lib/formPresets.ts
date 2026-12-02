import { optionAnswers, scaleAnswers } from "@shared/answerSet";
import { FieldType, type FormConfiguration } from "@shared/types";

// A preset form template baked into the app. `build` returns a fresh form
// with new ids on every call, so adding the same preset twice never collides.
export interface FormPreset {
	key: string;
	name: string;
	description: string;
	// Which kind of form the preset is designed for. Daily presets are
	// reflective end-of-day layouts, quick presets are short in-the-moment
	// captures, so each kind gets its own list in the form configurator.
	kind: "daily" | "quick";
	build: () => FormConfiguration;
}

function ids() {
	return crypto.randomUUID();
}

// Every preset field takes its id and its label from its name; only the kind
// of field and its extra configuration differ between builders.
function baseField(name: string, summary: boolean) {
	return { id: ids(), name, label: name, summary };
}

function textField(name: string, summary = false) {
	return { ...baseField(name, summary), type: FieldType.Text as const };
}

function numberField(name: string) {
	return { ...baseField(name, false), type: FieldType.Number as const };
}

function booleanField(name: string) {
	return { ...baseField(name, false), type: FieldType.Boolean as const };
}

function moodField(name: string, summary = false) {
	return {
		...baseField(name, summary),
		type: FieldType.Mood as const,
		...scaleAnswers(),
	};
}

function multiselectField(name: string, options: string[]) {
	return {
		...baseField(name, false),
		type: FieldType.Multiselect as const,
		...optionAnswers(options),
	};
}

function markdownField(name: string) {
	return { ...baseField(name, false), type: FieldType.Markdown as const };
}

function makeForm(
	name: string,
	icon: string,
	groups: { name: string; fields: FormConfiguration["groups"][number]["fields"] }[],
): FormConfiguration {
	return {
		id: ids(),
		name,
		icon,
		groups: groups.map((group) => ({
			id: ids(),
			name: group.name,
			fields: group.fields,
		})),
	};
}

export const FORM_PRESETS: FormPreset[] = [
	{
		key: "daily-reflection",
		name: "Daily Reflection",
		description: "Mood, energy, sleep and highlights.",
		kind: "daily",
		build: () =>
			makeForm("Daily Reflection", "sunrise", [
				{
					name: "Daily Reflection",
					fields: [
						moodField("Mood", true),
						moodField("Energy Level"),
						numberField("Hours of Sleep"),
						booleanField("Worked Out"),
						multiselectField("Water Intake", ["Less than 1L", "1–2L", "More than 2L"]),
						textField("Highlights of the Day"),
						textField("Notes"),
					],
				},
			]),
	},
	{
		key: "quick-entry",
		name: "Quick Entry",
		description: "A fast mood check with a note.",
		kind: "quick",
		build: () =>
			makeForm("Quick Entry", "zap", [
				{
					name: "Quick Entry",
					fields: [
						moodField("Mood", true),
						textField("What's on Your Mind"),
						multiselectField("Tags", ["Work", "Health", "Family", "Friends", "Ideas"]),
					],
				},
			]),
	},
	{
		key: "meal-tracker",
		name: "Meal Tracker",
		description: "Meals, water and notes.",
		kind: "quick",
		build: () =>
			makeForm("Meal Tracker", "utensils-crossed", [
				{
					name: "Meals",
					fields: [
						multiselectField("Meals Eaten", ["Breakfast", "Lunch", "Dinner", "Snacks"]),
						multiselectField("Water Intake", ["Less than 1L", "1–2L", "More than 2L"]),
						textField("Notes"),
					],
				},
			]),
	},
	{
		key: "reading-log",
		name: "Reading Log",
		description: "Book, pages and takeaways.",
		kind: "daily",
		build: () =>
			makeForm("Reading Log", "book-open", [
				{
					name: "Reading",
					fields: [
						textField("Book", true),
						numberField("Pages Read"),
						moodField("Enjoyment"),
						markdownField("Takeaways"),
					],
				},
			]),
	},
	{
		key: "gratitude-practice",
		name: "Gratitude Practice",
		description: "Three gratitudes and a good moment.",
		kind: "daily",
		build: () =>
			makeForm("Gratitude Practice", "heart", [
				{
					name: "Gratitude",
					fields: [
						textField("Grateful For", true),
						textField("Good Moment Today"),
						textField("Someone to Thank"),
						booleanField("Wrote in Detail"),
					],
				},
			]),
	},
];

const PRESET_BY_KEY = new Map(FORM_PRESETS.map((preset) => [preset.key, preset]));

export function getFormPreset(key: string): FormPreset | undefined {
	return PRESET_BY_KEY.get(key);
}
