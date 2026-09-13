import {
  FieldType,
  type FormConfiguration,
  type FormFieldConfiguration,
} from "../../../shared/types";

// Field options are edited as a comma/newline separated string (optionTexts,
// keyed by field id) and parsed into arrays when persisting.
export function parseOptions(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

// A field's display label mirrors its single editable name so the rendered
// forms and the configurator stay in sync without an extra input.
function serializeField(
  field: FormFieldConfiguration,
  optionsText: string,
): FormFieldConfiguration {
  const name = field.name.trim();
  const base = { id: field.id, name, label: name };
  switch (field.type) {
    case FieldType.Number:
      return { ...base, type: FieldType.Number };
    case FieldType.Boolean:
      return { ...base, type: FieldType.Boolean };
    case FieldType.Multiselect:
      return {
        ...base,
        type: FieldType.Multiselect,
        options: parseOptions(optionsText),
      };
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
      if (field.type === FieldType.Multiselect) {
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
    }
  }
  return null;
}