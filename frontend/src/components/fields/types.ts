// The value handed to every per-type field component: text binds as text,
// numbers bind natively, booleans bind as real booleans, and multiselect and
// pill box answers bind as the list of selected options.
export type FieldModelValue = string | number | boolean | string[];
