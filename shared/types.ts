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
}

interface BaseFieldConfiguration extends Entity {
  name: string;
  label: string;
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

export type FormFieldConfiguration =
  | TextFieldConfiguration
  | NumberFieldConfiguration
  | BooleanFieldConfiguration
  | MultiselectFieldConfiguration;

export interface FormEntry extends Entity {
  formId: string;
  fieldValues: FieldValue[];
}

export interface FieldValue extends Entity {
  fieldConfig: FormFieldConfiguration;
  value: string;
}
