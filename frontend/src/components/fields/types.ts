// The value handed to every per-type field component: the form binds numbers
// natively and everything else as text (booleans ride the stored "true"/"false"
// string convention).
export type FieldModelValue = string | number;