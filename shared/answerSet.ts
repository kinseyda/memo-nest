import { FieldType } from "./types.js";
import type {
	AnswerSet,
	AnswerSetFieldConfiguration,
	FormFieldConfiguration,
} from "./types.js";

// A mood field's rating scale defaults to five steps, and can never be shorter
// than two: a one-step scale offers nothing to choose between, so it is not a
// rating at all.
export const DEFAULT_SCALE_MAX = 5;
export const MIN_SCALE_MAX = 2;

// The answer set a field accepts, or null when it takes free-form input. Every
// option-bearing field type projects onto the one AnswerSet shape here, so the
// configurator, the serializer and the form renderers narrow on `kind` instead
// of each deciding what a field type means. The switch is exhaustive over
// FieldType, so a new type cannot be added without deciding whether it answers
// from a configured set.
export function answerSet(field: AnswerSetFieldConfiguration): AnswerSet;
export function answerSet(field: FormFieldConfiguration): AnswerSet | null;
export function answerSet(field: FormFieldConfiguration): AnswerSet | null {
	switch (field.type) {
		case FieldType.Mood:
			return { kind: "scale", max: field.max };
		case FieldType.Multiselect:
		case FieldType.PillBox:
			return { kind: "options", options: field.options };
		case FieldType.Medication:
			// The acceptable answers are the medication names; each medication's
			// doses are configuration, not part of the answer set.
			return {
				kind: "options",
				options: field.medications.map((medication) => medication.name),
			};
		case FieldType.Text:
		case FieldType.Number:
		case FieldType.Boolean:
		case FieldType.Markdown:
		case FieldType.Weather:
			return null;
		default: {
			// Exhaustiveness check: unreachable while the cases above cover
			// every FieldType.
			const unhandled: never = field;
			return unhandled;
		}
	}
}

// Whether a field carries an answer set, narrowing it for callers that need the
// field itself rather than the projected set.
export function hasAnswerSet(
	field: FormFieldConfiguration,
): field is AnswerSetFieldConfiguration {
	return answerSet(field) !== null;
}

// A mood field's stored answer set: the scale length is the whole of it.
export function scaleAnswers(max: number = DEFAULT_SCALE_MAX): { max: number } {
	return { max };
}

// A selection field's stored answer set: a copy of the option list, so configs
// built from a preset never share one array.
export function optionAnswers(options: string[]): { options: string[] } {
	return { options: [...options] };
}
