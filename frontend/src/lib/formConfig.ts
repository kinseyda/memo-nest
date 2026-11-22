import { DEFAULT_FORM_ICON } from "@/lib/formIcons";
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
		name: form.name.trim(),
		icon: form.icon ?? DEFAULT_FORM_ICON,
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

// A detached copy of a form layout. Entries record one at submission time, and
// the store is plain JSON, so a JSON round-trip is the copy.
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
