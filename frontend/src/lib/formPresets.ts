import { optionAnswers, scaleAnswers } from "@shared/answerSet";
import { randomUUID } from "@shared/uuid";
import {
	FieldType,
	type FormConfiguration,
	type MedicationDose,
} from "@shared/types";

// A preset form template baked into the app. `build` returns a fresh form
// with new ids on every call, so adding the same preset twice never collides.
export interface FormPreset {
	key: string;
	name: string;
	description: string;
	// The icon the built form starts with. The preset list shows it before the
	// name, so it has to read well on its own.
	icon: string;
	// Which kind of form the preset is designed for. Daily presets are
	// reflective end-of-day layouts, quick presets are short in-the-moment
	// captures, so each kind gets its own list in the form configurator.
	kind: "daily" | "quick";
	build: () => FormConfiguration;
}

// A group without an id: makeForm assigns one per build.
type PresetGroups = {
	name: string;
	fields: FormConfiguration["groups"][number]["fields"];
}[];

// `groups` is a factory so every build gets new field ids.
interface PresetConfig {
	key: string;
	name: string;
	description: string;
	icon: string;
	kind: "daily" | "quick";
	groups: () => PresetGroups;
}

function makePreset(config: PresetConfig): FormPreset {
	return {
		key: config.key,
		name: config.name,
		description: config.description,
		icon: config.icon,
		kind: config.kind,
		build: () => makeForm(config.name, config.icon, config.groups()),
	};
}

function ids() {
	return randomUUID();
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

// A medication field logs one readable entry per medication, so a preset names
// the medications it expects and gives each one its own starting dose and step.
// The doses are copied so two builds never share one object.
function medicationField(name: string, medications: MedicationDose[]) {
	return {
		...baseField(name, false),
		type: FieldType.Medication as const,
		medications: medications.map((medication) => ({ ...medication })),
	};
}

function makeForm(
	name: string,
	icon: string,
	groups: PresetGroups,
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
	makePreset({
		key: "daily-reflection",
		name: "Daily Reflection",
		description: "A daily check-in for mood, energy, sleep and highlights.",
		icon: "sun",
		kind: "daily",
		groups: () => [
			{
				name: "Daily Reflection",
				fields: [
					moodField("Mood", true),
					moodField("Energy Level"),
					numberField("Hours of Sleep"),
					booleanField("Worked Out"),
					multiselectField("Water Intake", [
						"Less than 1L",
						"1–2L",
						"More than 2L",
					]),
					textField("Highlights of the Day"),
					textField("Notes"),
				],
			},
		],
	}),
	makePreset({
		key: "quick-entry",
		name: "Quick Entry",
		description: "A fast mood check with a note.",
		icon: "zap",
		kind: "quick",
		groups: () => [
			{
				name: "Quick Entry",
				fields: [
					moodField("Mood", true),
					textField("What's on Your Mind"),
					multiselectField("Tags", [
						"Work",
						"Health",
						"Family",
						"Friends",
						"Ideas",
					]),
				],
			},
		],
	}),
	makePreset({
		key: "meal-tracker",
		name: "Meal Tracker",
		description: "A daily log for meals, water and notes.",
		icon: "utensils-crossed",
		kind: "quick",
		groups: () => [
			{
				name: "Meals",
				fields: [
					multiselectField("Meals Eaten", [
						"Breakfast",
						"Lunch",
						"Dinner",
						"Snacks",
					]),
					multiselectField("Water Intake", [
						"Less than 1L",
						"1–2L",
						"More than 2L",
					]),
					textField("Notes"),
				],
			},
		],
	}),
	makePreset({
		key: "medication-log",
		name: "Medication Log",
		description: "A log for five common medications and the dose taken.",
		icon: "pill",
		kind: "quick",
		groups: () => [
			{
				name: "Medication",
				fields: [
					medicationField("Medication", [
						{ name: "Ibuprofen", startDose: 200, doseStep: 200, unit: "mg" },
						{
							name: "Acetaminophen",
							startDose: 500,
							doseStep: 500,
							unit: "mg",
						},
						{ name: "Aspirin", startDose: 81, doseStep: 81, unit: "mg" },
						{ name: "Cetirizine", startDose: 10, doseStep: 10, unit: "mg" },
						{ name: "Vitamin D", startDose: 1000, doseStep: 1000, unit: "IU" },
					]),
				],
			},
		],
	}),
	makePreset({
		key: "reading-log",
		name: "Reading Log",
		description: "A log for the book, the pages read and takeaways.",
		icon: "book-open",
		kind: "daily",
		groups: () => [
			{
				name: "Reading",
				fields: [
					textField("Book", true),
					numberField("Pages Read"),
					moodField("Enjoyment"),
					markdownField("Takeaways"),
				],
			},
		],
	}),
	makePreset({
		key: "gratitude-practice",
		name: "Gratitude Practice",
		description: "A daily practice for three gratitudes and a good moment.",
		icon: "heart",
		kind: "daily",
		groups: () => [
			{
				name: "Gratitude",
				fields: [
					textField("Grateful For", true),
					textField("Good Moment Today"),
					textField("Someone to Thank"),
					booleanField("Wrote in Detail"),
				],
			},
		],
	}),
];

const PRESET_BY_KEY = new Map(
	FORM_PRESETS.map((preset) => [preset.key, preset]),
);

export function getFormPreset(key: string): FormPreset | undefined {
	return PRESET_BY_KEY.get(key);
}
