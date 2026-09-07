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
}

export interface FormConfiguration extends Entity {
  groups: FieldGroup[];
}

export interface FieldGroup extends Entity {
  name: string;
  fields: FormField[];
}

export interface FormField extends Entity {
  name: string;
  label: string;
  type: FieldType;
}

export enum FieldType {
  Text = "text",
  Number = "number",
  Boolean = "boolean",
  Multiselect = "multiselect",
}

export interface FormEntry extends Entity {
  formId: string;
  fieldValues: FieldValue[];
}

export interface FieldValue extends Entity {
  fieldId: string;
  value: string;
}
