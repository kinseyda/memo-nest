import type { AuthenticatedUser } from "./trpc.js";

export interface Entity {
  id: string; // UUID
}
export interface JournalConfiguration extends Entity {
  name: string;
  dailyFormConfiguration: FormConfiguration;
  quickFormConfiguration: FormConfiguration;
}

export interface DayRecord extends Entity {
  date: string; // YYYY-MM-DD
  dailyFormEntry: FormEntry;
  quickFormEntries: FormEntry[];
}

export interface DayRecordPayload {
  fileName: string;
  id: string;
  date: string; // YYYY-MM-DD
  // The first submitted field marked `summary`, or null when none is set.
  summary: string | null;
}

export interface FormConfiguration extends Entity {
  groups: FieldGroup[];
}

export interface FieldGroup extends Entity {
  name: string;
  fields: FormFieldConfiguration[];
}

export enum FieldType {
  Text = "text",
  Number = "number",
  Boolean = "boolean",
  Multiselect = "multiselect",
  Mood = "mood",
}

interface BaseFieldConfiguration extends Entity {
  name: string;
  label: string;
  // When true, the value of the first matching field in a submission is shown
  // as the entry's summary line in list views.
  summary: boolean;
}

export interface TextFieldConfiguration extends BaseFieldConfiguration {
  type: FieldType.Text;
}

export interface NumberFieldConfiguration extends BaseFieldConfiguration {
  type: FieldType.Number;
}

export interface BooleanFieldConfiguration extends BaseFieldConfiguration {
  type: FieldType.Boolean;
}

export interface MultiselectFieldConfiguration extends BaseFieldConfiguration {
  type: FieldType.Multiselect;
  options: string[];
}

export interface MoodFieldConfiguration extends BaseFieldConfiguration {
  type: FieldType.Mood;
  // Top of the mood rating scale (e.g. 5 renders a 1–5 slider).
  max: number;
}

export type FormFieldConfiguration =
  | TextFieldConfiguration
  | NumberFieldConfiguration
  | BooleanFieldConfiguration
  | MultiselectFieldConfiguration
  | MoodFieldConfiguration;

export interface FormEntry extends Entity {
  formId: string;
  fieldValues: FieldValue[];
}

export interface FieldValue extends Entity {
  fieldConfig: FormFieldConfiguration;
  value: string;
}
