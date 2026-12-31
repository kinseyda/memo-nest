export interface Entity {
	id: string; // UUID
}
// The journal entity: its display name plus the templates that define what a
// day record's forms look like. Despite the "Configuration" name, it describes
// the whole journal (there is no separate journal record — day records hold the
// actual entries). A journal holds any number of daily and quick forms; each
// form's name labels it wherever the user has to choose one.
export interface JournalConfiguration extends Entity {
	name: string;
	// Local wall-clock time (HH:mm) at which daily forms move to the next day.
	// Absent means midnight. dailyFormDate() in shared/time.ts maps a moment to
	// the date a daily form belongs to under this boundary.
	dailyResetTime?: string;
	dailyForms: FormConfiguration[];
	quickForms: FormConfiguration[];
}

// The list-row shape returned by `listJournals`: just what a journal card needs.
// The full JournalConfiguration (with every form group and field) is fetched on
// demand by `getJournalConfig`, so the list never pays for it.
export interface JournalListItem extends Entity {
	name: string;
}

export interface DayRecord extends Entity {
	date: string; // YYYY-MM-DD
	// One daily submission per (day, form): a second entry for the same form
	// replaces the first, while entries for other forms accumulate.
	dailyFormEntries: FormEntry[];
	quickFormEntries: QuickFormEntry[];
}

// Numeric reading that shades a list tile, separate from the summary text.
// Only fields with a rating scale produce one today, so tiles render without
// knowing which field type it came from.
export interface EntrySignal {
	value: number;
	max: number;
}

// The list-row shape returned by `listDayRecords`: one entry per day, cheap to
// render without loading the full record.
export interface DayRecordListItem {
	fileName: string;
	id: string;
	date: string; // YYYY-MM-DD
	// The first submitted field marked `summary`, or null when none is set.
	summary: string | null;
	// The tile signal of that summary field, or null when it carries none.
	// Tiles colour each entry against the form it actually answered.
	signal: EntrySignal | null;
	// How many daily and quick form entries the day holds, so a list row can
	// show what the day contains without loading the whole record.
	dailyCount: number;
	quickCount: number;
}

export interface FormConfiguration extends Entity {
	// Label shown in the chooser, the form subheading and the configurator.
	name: string;
	// Key into the frontend's curated icon registry. Optional so every form
	// renders even without an explicit choice; the UI shows the default
	// icon when the key is missing or unknown.
	icon?: string;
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
	PillBox = "pillbox",
	Medication = "medication",
	Markdown = "markdown",
	Weather = "weather",
}

// The answers a field accepts when it is not free-form: a mood field offers a
// 1..max rating scale, while multiselect, pill box and medication fields offer
// an explicit option list. Both are one concept — a configured set of acceptable
// answers — so every consumer narrows on `kind` instead of on the field type.
// `answerSet()` in answerSet.ts projects a field onto this union; each field
// stores its set as flat properties so configs stay plain JSON.
export type AnswerSet =
	{ kind: "options"; options: string[] } | { kind: "scale"; max: number };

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
	// The option half of the field's AnswerSet.
	options: string[];
}

export interface MoodFieldConfiguration extends BaseFieldConfiguration {
	type: FieldType.Mood;
	// Top of the mood rating scale (e.g. 5 renders a 1–5 slider), which is the
	// scale half of the field's AnswerSet.
	max: number;
}

// Like a multiselect, but every option is visible at once as a toggleable pill
// instead of hiding behind a dropdown.
export interface PillBoxFieldConfiguration extends BaseFieldConfiguration {
	type: FieldType.PillBox;
	// The option half of the field's AnswerSet.
	options: string[];
}

// One capsule on a medication field: the medication's name, the dose that
// capsule starts at, how far one press of its stepper moves, and the unit it is
// measured in. The doses live here rather than on the field because two
// medications rarely share a dose or a unit.
export interface MedicationDose {
	name: string;
	startDose: number;
	doseStep: number;
	unit: string;
}

// A medication log: one capsule per medication, plus a stepper for its dose.
// The answer is stored as a list of readable strings ("Ibuprofen 200 mg"), one
// per logged medication, so summaries and read-only rows need no special case.
export interface MedicationFieldConfiguration extends BaseFieldConfiguration {
	type: FieldType.Medication;
	// The medications offered as capsules, each carrying its own dose and unit.
	// Their names are the option half of the field's AnswerSet.
	medications: MedicationDose[];
}

// The field types that answer from a configured set, so one control can edit
// them all and one helper can read them.
export type AnswerSetFieldConfiguration =
	| MultiselectFieldConfiguration
	| MoodFieldConfiguration
	| PillBoxFieldConfiguration
	| MedicationFieldConfiguration;

// Long-form free text written as Markdown source. The source is what gets
// stored; rendering happens on the client, so a field is just text with a
// different presentation.
export interface MarkdownFieldConfiguration extends BaseFieldConfiguration {
	type: FieldType.Markdown;
}

// The weather sub-fields a weather field can show. Each one has its own
// visibility toggle and unit so a user can keep only the readings they care
// about.
export type WeatherSubFieldKey =
	| "temperature"
	| "feelsLike"
	| "conditions"
	| "humidity"
	| "wind"
	| "pressure"
	| "precipitation";

export interface WeatherSubFieldConfiguration {
	enabled: boolean;
	// Unit id from the sub-field's definition in shared/weather.ts; blank for
	// the text-only conditions sub-field.
	unit: string;
}

// Stored weather values keyed by sub-field, with numbers kept as strings so
// every sub-field shares one simple reading shape.
export type WeatherReading = Partial<Record<WeatherSubFieldKey, string>>;

// A weather log. Manual mode shows editable sub-fields to fill in by hand;
// API mode shows the same sub-fields read-only with a refresh button that
// fills them from the current location's weather.
export interface WeatherFieldConfiguration extends BaseFieldConfiguration {
	type: FieldType.Weather;
	mode: "manual" | "api";
	subFields: Record<WeatherSubFieldKey, WeatherSubFieldConfiguration>;
}

export type FormFieldConfiguration =
	| TextFieldConfiguration
	| NumberFieldConfiguration
	| BooleanFieldConfiguration
	| MultiselectFieldConfiguration
	| MoodFieldConfiguration
	| PillBoxFieldConfiguration
	| MedicationFieldConfiguration
	| MarkdownFieldConfiguration
	| WeatherFieldConfiguration;

export interface FormEntry extends Entity {
	formId: string;
	// The complete form layout the entry was submitted with. The entry stays
	// readable as the journal's configuration evolves, and the editor can reopen
	// the submission against the form it answered.
	formConfiguration: FormConfiguration;
	submissions: FieldSubmission[];
}

// A quick entry is a form entry plus the local clock time it was captured at
// (HH:mm:ss, to the nearest second). The day record's date supplies the
// calendar day.
export interface QuickFormEntry extends FormEntry {
	time: string;
}

// One submitted answer: the field it answers and the stored value. The entry's
// formConfiguration snapshot is the single source of the field's label, type
// and options.
export interface FieldSubmission extends Entity {
	fieldId: string;
	// Per-type stored value: text/number/mood/markdown as text, weather as a
	// JSON object string of sub-field values, booleans natively, and
	// multiselect/pill box/medication answers as a list (selected options, or
	// one readable entry per logged medication).
	value: string | boolean | string[];
}
