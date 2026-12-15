// The value handed to every per-type field component: text binds as text,
// numbers bind natively, booleans bind as real booleans, and multiselect, pill
// box and medication answers bind as lists (selected options, or one readable
// entry per logged medication).
export type FieldModelValue = string | number | boolean | string[];
