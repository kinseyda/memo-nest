import {
	FieldType,
	type FormConfiguration,
	type FormFieldConfiguration,
	type MarkdownFieldConfiguration,
	type MultiselectFieldConfiguration,
	type PillBoxFieldConfiguration,
} from "@shared/types";

// Field options are edited as a comma/newline separated string (optionTexts,
// keyed by field id) and parsed into arrays when persisting.
export function parseOptions(text: string): string[] {
	return text
		.split(/[\n,]/)
		.map((item) => item.trim())
		.filter(Boolean);
}

// The types that answer with a selection out of a configured option list, and
// so need that list edited and rendered in the configurator.
export function hasOptions(
	field: FormFieldConfiguration,
): field is MultiselectFieldConfiguration | PillBoxFieldConfiguration {
	return (
		field.type === FieldType.Multiselect || field.type === FieldType.PillBox
	);
}

// The types whose answer is a document rather than a compact value, so its
// read-only row needs the full width instead of the fixed value column.
export function isLongForm(
	field: FormFieldConfiguration,
): field is MarkdownFieldConfiguration {
	return field.type === FieldType.Markdown;
}

// Mood fields default to a 1–5 slider; the editor lets users change max.
export const MOOD_MAX_DEFAULT = 5;
const MOOD_MAX_MIN = 2;

// The editor-facing scale: the value the user last typed, with a fresh mood
// field (or a field switched to mood) falling back to the default.
export function moodScale(field: FormFieldConfiguration): number {
	if (field.type !== FieldType.Mood) return MOOD_MAX_DEFAULT;
	return Number.isFinite(field.max) ? field.max : MOOD_MAX_DEFAULT;
}

// The persisted scale: clamped to a usable minimum so a quirky draft can't
// serialize into a slider that degrades to a single value.
export function moodMax(field: FormFieldConfiguration): number {
	return Math.max(MOOD_MAX_MIN, Math.round(moodScale(field)));
}

// A field's display label mirrors its single editable name so the rendered
// forms and the configurator stay in sync without an extra input.
function serializeField(
	field: FormFieldConfiguration,
	optionsText: string,
): FormFieldConfiguration {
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
				options: parseOptions(optionsText),
			};
		case FieldType.Mood:
			return { ...base, type: FieldType.Mood, max: moodMax(field) };
		case FieldType.Markdown:
			return { ...base, type: FieldType.Markdown };
		default:
			return { ...base, type: FieldType.Text };
	}
}

export function serializeForm(
	form: FormConfiguration,
	optionTexts: Record<string, string>,
): FormConfiguration {
	return {
		id: form.id,
		groups: form.groups.map((group) => ({
			id: group.id,
			name: group.name.trim(),
			fields: group.fields.map((field) =>
				serializeField(field, optionTexts[field.id] ?? ""),
			),
		})),
	};
}

export function hydrateOptions(
	form: FormConfiguration,
	optionTexts: Record<string, string>,
): void {
	for (const group of form.groups) {
		for (const field of group.fields) {
			if (hasOptions(field)) {
				optionTexts[field.id] = field.options.join(", ");
			}
		}
	}
}

export function validateForm(form: FormConfiguration): string | null {
	if (form.groups.length === 0) {
		return "Add at least one group before saving.";
	}
	for (const group of form.groups) {
		if (!group.name.trim()) return "Every group needs a name.";
		for (const field of group.fields) {
			if (!field.name.trim()) return "Every field needs a name.";
			if (
				field.type === FieldType.Mood &&
				(!Number.isInteger(field.max) || field.max < 2)
			) {
				return `"${field.name.trim()}" needs a rating scale of at least 2.`;
			}
		}
	}
	return null;
}
