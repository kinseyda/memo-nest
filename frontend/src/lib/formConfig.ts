import { DEFAULT_FORM_ICON } from "@/lib/formIcons";
import { answerSet, DEFAULT_SCALE_MAX, MIN_SCALE_MAX } from "@shared/answerSet";
import {
	normalizeWeatherSubFields,
	parseWeatherReading,
	weatherSubFieldDefinition,
} from "@shared/weather";
import {
	FieldType,
	type FormConfiguration,
	type FormFieldConfiguration,
	type MedicationDose,
	type MedicationFieldConfiguration,
	type MoodFieldConfiguration,
	type MultiselectFieldConfiguration,
	type PillBoxFieldConfiguration,
	type WeatherFieldConfiguration,
	type WeatherSubFieldKey,
} from "@shared/types";

// The two form collections a journal keeps. The route, the store and the views
// all name them with the same pair of strings.
export type FormKind = "daily" | "quick";

export const FORM_KIND_OPTIONS: { value: FormKind; label: string }[] = [
	{ value: "daily", label: "Daily" },
	{ value: "quick", label: "Quick" },
];

// Every field type, in the order the configurator lists them, with the label
// the inspector shows. Declared once so the desktop select and the mobile type
// grid cannot drift apart.
export const FIELD_TYPE_OPTIONS: { value: FieldType; label: string }[] = [
	{ value: FieldType.Text, label: "Text" },
	{ value: FieldType.Number, label: "Number" },
	{ value: FieldType.Boolean, label: "Yes / no" },
	{ value: FieldType.Multiselect, label: "Checkboxes" },
	{ value: FieldType.Mood, label: "Mood" },
	{ value: FieldType.PillBox, label: "Pill box" },
	{ value: FieldType.Medication, label: "Medication" },
	{ value: FieldType.Markdown, label: "Long text" },
	{ value: FieldType.Weather, label: "Weather" },
];

export function fieldTypeLabel(type: FieldType): string {
	return (
		FIELD_TYPE_OPTIONS.find((option) => option.value === type)?.label ?? type
	);
}

// The types whose answer is a list, so the stored value is a string array:
// selected options for the option fields, and one readable entry per logged
// medication for a medication field.
export function hasOptions(
	field: FormFieldConfiguration,
): field is
	| MultiselectFieldConfiguration
	| PillBoxFieldConfiguration
	| MedicationFieldConfiguration {
	return (
		field.type === FieldType.Multiselect ||
		field.type === FieldType.PillBox ||
		field.type === FieldType.Medication
	);
}

// A new medication starts in milligrams at one, with a step of one, so the
// stepper moves in whole doses until the user says otherwise.
export const DEFAULT_MEDICATION_UNIT = "mg";
export const DEFAULT_MEDICATION_START_DOSE = 1;
export const DEFAULT_MEDICATION_DOSE_STEP = 1;

// A submitted answer stores only its field id; the entry's form snapshot is
// the source of the field's label, type and options.
export function findFormField(
	form: FormConfiguration,
	fieldId: string,
): FormFieldConfiguration | null {
	for (const group of form.groups) {
		const field = group.fields.find((candidate) => candidate.id === fieldId);
		if (field) return field;
	}
	return null;
}

// The scale a mood field's editor shows: a draft whose scale was cleared, or
// hand-edited below one step, falls back to the default length so the control
// always reads a real range.
export function fieldScale(field: FormFieldConfiguration): number {
	const answers = answerSet(field);
	if (answers?.kind !== "scale") return DEFAULT_SCALE_MAX;
	return Number.isFinite(answers.max) && answers.max >= 1
		? answers.max
		: DEFAULT_SCALE_MAX;
}

// The persisted scale: clamped to a usable minimum so a draft cannot serialize
// into a slider that degrades to a single value.
function storedScale(field: FormFieldConfiguration): number {
	return Math.max(MIN_SCALE_MAX, Math.round(fieldScale(field)));
}

// The two answer-set writers. Each takes the field type it can configure and
// returns a fresh field, so the caller replaces the draft object rather than
// mutating a shared one; a write the type cannot carry is a compile error.
export function setScale(
	field: MoodFieldConfiguration,
	max: number,
): MoodFieldConfiguration {
	return { ...field, max };
}

export function setOptions(
	field: MultiselectFieldConfiguration | PillBoxFieldConfiguration,
	options: string[],
): MultiselectFieldConfiguration | PillBoxFieldConfiguration {
	const seen = new Set<string>();
	const cleaned: string[] = [];
	for (const option of options) {
		const value = option.trim();
		if (!value || seen.has(value.toLowerCase())) continue;
		seen.add(value.toLowerCase());
		cleaned.push(value);
	}
	return { ...field, options: cleaned };
}

// Each capsule carries its own doses, so the writers below replace the whole
// medication list instead of one property. A name already in the list, or a
// blank one, leaves the field untouched: the caller compares the result to know
// whether the add went through.
export function addMedication(
	field: MedicationFieldConfiguration,
	name: string,
): MedicationFieldConfiguration {
	const value = name.split(",")[0]?.trim() ?? "";
	if (!value) return field;
	const exists = field.medications.some(
		(medication) => medication.name.toLowerCase() === value.toLowerCase(),
	);
	if (exists) return field;
	return {
		...field,
		medications: [
			...field.medications,
			{
				name: value,
				startDose: DEFAULT_MEDICATION_START_DOSE,
				doseStep: DEFAULT_MEDICATION_DOSE_STEP,
				unit: DEFAULT_MEDICATION_UNIT,
			},
		],
	};
}

export function removeMedication(
	field: MedicationFieldConfiguration,
	index: number,
): MedicationFieldConfiguration {
	return {
		...field,
		medications: field.medications.filter((_, i) => i !== index),
	};
}

// The dose of one medication: its starting number, its step and the unit both
// are measured in. A dose that is not a usable number keeps the current one, so
// the stepper never loses its step while the field is edited.
export function setMedicationDose(
	field: MedicationFieldConfiguration,
	index: number,
	values: { startDose?: number; doseStep?: number; unit?: string },
): MedicationFieldConfiguration {
	const medication = field.medications[index];
	if (!medication) return field;
	const startDose = Number.isFinite(values.startDose)
		? Math.max(0, Math.round(values.startDose as number))
		: medication.startDose;
	const doseStep = Number.isFinite(values.doseStep)
		? Math.max(1, Math.round(values.doseStep as number))
		: medication.doseStep;
	const unit = (values.unit ?? medication.unit).trim();
	return {
		...field,
		medications: field.medications.map((current, i) =>
			i === index ? { ...current, startDose, doseStep, unit } : current,
		),
	};
}

// The weather configuration writers. Each returns a fresh field so the
// inspector replaces its draft instead of mutating a shared object; a unit the
// sub-field does not define is refused.
export function setWeatherMode(
	field: WeatherFieldConfiguration,
	mode: "manual" | "api",
): WeatherFieldConfiguration {
	return { ...field, mode };
}

export function setWeatherSubFieldEnabled(
	field: WeatherFieldConfiguration,
	key: WeatherSubFieldKey,
	enabled: boolean,
): WeatherFieldConfiguration {
	return {
		...field,
		subFields: {
			...field.subFields,
			[key]: { ...field.subFields[key], enabled },
		},
	};
}

export function setWeatherSubFieldUnit(
	field: WeatherFieldConfiguration,
	key: WeatherSubFieldKey,
	unit: string,
): WeatherFieldConfiguration {
	const definition = weatherSubFieldDefinition(key);
	if (!definition?.units.some((option) => option.value === unit)) return field;
	return {
		...field,
		subFields: {
			...field.subFields,
			[key]: { ...field.subFields[key], unit },
		},
	};
}

// A field's display label mirrors its single editable name so the rendered
// forms and the configurator stay in sync without an extra input.
function serializeField(field: FormFieldConfiguration): FormFieldConfiguration {
	const name = field.name.trim();
	const base = { id: field.id, name, label: name, summary: field.summary };
	switch (field.type) {
		case FieldType.Number:
			return { ...base, type: FieldType.Number };
		case FieldType.Boolean:
			return { ...base, type: FieldType.Boolean };
		case FieldType.Multiselect:
		case FieldType.PillBox:
			return {
				...base,
				type: field.type,
				options: (field.options ?? [])
					.map((option) => option.trim())
					.filter(Boolean),
			};
		case FieldType.Medication: {
			// Names are the keys a stored answer matches, so a blank or repeated
			// one is dropped here rather than left to confuse the capsule strip.
			const seen = new Set<string>();
			const medications: MedicationDose[] = [];
			for (const medication of field.medications) {
				const name = medication.name.trim();
				if (!name || seen.has(name.toLowerCase())) continue;
				seen.add(name.toLowerCase());
				medications.push({
					name,
					startDose: Math.max(0, Math.round(medication.startDose)),
					doseStep: Math.max(1, Math.round(medication.doseStep)),
					unit: medication.unit.trim(),
				});
			}
			return { ...base, type: FieldType.Medication, medications };
		}
		case FieldType.Mood:
			return { ...base, type: FieldType.Mood, max: storedScale(field) };
		case FieldType.Markdown:
			return { ...base, type: FieldType.Markdown };
		case FieldType.Weather:
			return {
				...base,
				type: FieldType.Weather,
				mode: field.mode === "api" ? "api" : "manual",
				subFields: normalizeWeatherSubFields(field.subFields),
			};
		default:
			return { ...base, type: FieldType.Text };
	}
}

export function serializeForm(form: FormConfiguration): FormConfiguration {
	return {
		id: form.id,
		name: form.name.trim(),
		icon: form.icon ?? DEFAULT_FORM_ICON,
		groups: form.groups.map((group) => ({
			id: group.id,
			name: group.name.trim(),
			fields: group.fields.map(serializeField),
		})),
	};
}

// A detached copy of a form layout. Entries record one at submission time, and
// the store is plain JSON, so a JSON round-trip is the copy.
// Whether a stored answer counts as filled in for its field. Booleans count
// only when checked, option lists when at least one item is picked, and
// weather when any sub-field carries a reading.
export function submissionIsFilled(
	field: FormFieldConfiguration,
	value: string | boolean | string[],
): boolean {
	if (field.type === FieldType.Weather) {
		const reading = parseWeatherReading(value);
		return Object.values(reading).some(
			(entry) => typeof entry === "string" && entry.trim() !== "",
		);
	}
	if (field.type === FieldType.Boolean) {
		return value === true || value === "true";
	}
	if (Array.isArray(value)) return value.length > 0;
	return String(value).trim() !== "";
}

export function snapshotFormConfiguration(
	form: FormConfiguration,
): FormConfiguration {
	return JSON.parse(JSON.stringify(form)) as FormConfiguration;
}

// A stable fingerprint of a field's configuration, independent of property
// order, so a stored snapshot can be compared with its live definition.
function fieldSignature(field: FormFieldConfiguration): string {
	return JSON.stringify(
		Object.keys(field)
			.sort()
			.map((key) => [key, (field as unknown as Record<string, unknown>)[key]]),
	);
}

// Whether the journal's form changed since an entry was submitted: the form or
// one of its groups or fields was added, removed, renamed, reordered or
// reconfigured. Group ids and the form id are internal, so a reused layout
// under a new id is not a visible change.
export function formConfigurationsDiffer(
	current: FormConfiguration,
	submitted: FormConfiguration,
): boolean {
	if (current.name.trim() !== submitted.name.trim()) return true;
	if ((current.icon ?? "") !== (submitted.icon ?? "")) return true;
	if (current.groups.length !== submitted.groups.length) return true;
	return current.groups.some((group, index) => {
		const submittedGroup = submitted.groups[index];
		if (group.name !== submittedGroup.name) return true;
		if (group.fields.length !== submittedGroup.fields.length) return true;
		return group.fields.some(
			(field, fieldIndex) =>
				fieldSignature(field) !==
				fieldSignature(submittedGroup.fields[fieldIndex]),
		);
	});
}

export function validateForm(form: FormConfiguration): string | null {
	if (!form.name.trim()) return "Every form needs a name.";
	if (form.groups.length === 0) {
		return "Add at least one group before saving.";
	}
	for (const group of form.groups) {
		if (!group.name.trim()) return "Every group needs a name.";
		for (const field of group.fields) {
			if (!field.name.trim()) return "Every field needs a name.";
			if (field.type === FieldType.Medication) {
				if (field.medications.length === 0) {
					return `"${field.name.trim()}" needs at least one medication.`;
				}
				const unusable = field.medications.some(
					(medication) =>
						!Number.isInteger(medication.doseStep) || medication.doseStep < 1,
				);
				if (unusable) {
					return `"${field.name.trim()}" needs a dose step of at least 1.`;
				}
			}
			const answers = answerSet(field);
			if (
				answers?.kind === "options" &&
				(answers.options ?? []).every((option) => !option.trim())
			) {
				return `"${field.name.trim()}" needs at least one option.`;
			}
			if (
				answers?.kind === "scale" &&
				(!Number.isInteger(answers.max) || answers.max < MIN_SCALE_MAX)
			) {
				return `"${field.name.trim()}" needs a rating scale of at least ${MIN_SCALE_MAX}.`;
			}
		}
	}
	return null;
}
