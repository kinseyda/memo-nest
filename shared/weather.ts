import type {
	WeatherFieldConfiguration,
	WeatherReading,
	WeatherSubFieldConfiguration,
	WeatherSubFieldKey,
} from "./types.js";

// One unit a weather sub-field can be configured in; `value` is what the stored
// configuration carries, `label` is what the form and editor show.
export interface WeatherUnitOption {
	value: string;
	label: string;
}

// Static description of a weather sub-field: its label, whether it takes a
// number or text, and the units it can be shown in. Declared once here so the
// configurator, the form renderer and the stored schema share one vocabulary.
export interface WeatherSubFieldDefinition {
	key: WeatherSubFieldKey;
	label: string;
	kind: "number" | "text";
	units: readonly WeatherUnitOption[];
	defaultUnit: string;
	defaultEnabled: boolean;
	placeholder?: string;
}

const TEMPERATURE_UNITS: readonly WeatherUnitOption[] = [
	{ value: "c", label: "°C" },
	{ value: "f", label: "°F" },
];

export const WEATHER_SUB_FIELDS: readonly WeatherSubFieldDefinition[] = [
	{
		key: "temperature",
		label: "Temperature",
		kind: "number",
		units: TEMPERATURE_UNITS,
		defaultUnit: "c",
		defaultEnabled: true,
		placeholder: "20",
	},
	{
		key: "feelsLike",
		label: "Feels like",
		kind: "number",
		units: TEMPERATURE_UNITS,
		defaultUnit: "c",
		defaultEnabled: false,
		placeholder: "20",
	},
	{
		key: "conditions",
		label: "Conditions",
		kind: "text",
		units: [],
		defaultUnit: "",
		defaultEnabled: true,
		placeholder: "Clear",
	},
	{
		key: "humidity",
		label: "Humidity",
		kind: "number",
		units: [{ value: "%", label: "%" }],
		defaultUnit: "%",
		defaultEnabled: true,
		placeholder: "50",
	},
	{
		key: "wind",
		label: "Wind",
		kind: "number",
		units: [
			{ value: "kmh", label: "km/h" },
			{ value: "mph", label: "mph" },
			{ value: "ms", label: "m/s" },
		],
		defaultUnit: "kmh",
		defaultEnabled: true,
		placeholder: "10",
	},
	{
		key: "pressure",
		label: "Pressure",
		kind: "number",
		units: [
			{ value: "hpa", label: "hPa" },
			{ value: "kpa", label: "kPa" },
			{ value: "inhg", label: "inHg" },
		],
		defaultUnit: "hpa",
		defaultEnabled: true,
		placeholder: "1013",
	},
	{
		key: "precipitation",
		label: "Precipitation",
		kind: "number",
		units: [
			{ value: "mm", label: "mm" },
			{ value: "in", label: "in" },
		],
		defaultUnit: "mm",
		defaultEnabled: false,
		placeholder: "0",
	},
];

const DEFINITIONS_BY_KEY = new Map(
	WEATHER_SUB_FIELDS.map((definition) => [definition.key, definition]),
);

export function weatherSubFieldDefinition(
	key: WeatherSubFieldKey,
): WeatherSubFieldDefinition | undefined {
	return DEFINITIONS_BY_KEY.get(key);
}

// A fresh sub-field configuration with every key present, used when a field
// switches to the weather type or when a stored draft is missing entries.
export function defaultWeatherSubFields(): Record<
	WeatherSubFieldKey,
	WeatherSubFieldConfiguration
> {
	const subFields = {} as Record<
		WeatherSubFieldKey,
		WeatherSubFieldConfiguration
	>;
	for (const definition of WEATHER_SUB_FIELDS) {
		subFields[definition.key] = {
			enabled: definition.defaultEnabled,
			unit: definition.defaultUnit,
		};
	}
	return subFields;
}

// Keeps a configuration's sub-fields valid: every known key is present, and a
// unit the sub-field cannot use falls back to its default.
export function normalizeWeatherSubFields(
	subFields: unknown,
): Record<WeatherSubFieldKey, WeatherSubFieldConfiguration> {
	const normalized = defaultWeatherSubFields();
	const source =
		subFields && typeof subFields === "object"
			? (subFields as Record<string, unknown>)
			: {};
	for (const definition of WEATHER_SUB_FIELDS) {
		const raw = source[definition.key];
		if (!raw || typeof raw !== "object") continue;
		const current = raw as Partial<WeatherSubFieldConfiguration>;
		const unit =
			definition.units.some((option) => option.value === current.unit)
				? (current.unit as string)
				: definition.defaultUnit;
		normalized[definition.key] = {
			enabled: current.enabled !== false,
			unit,
		};
	}
	return normalized;
}

// Reads a stored weather answer. The answer is stored as a JSON object of
// sub-field key to text value inside the normal string submission slot, so
// anything unparseable reads as an empty reading.
export function parseWeatherReading(value: unknown): WeatherReading {
	let parsed: unknown = value;
	if (typeof value === "string") {
		const text = value.trim();
		if (!text) return {};
		if (text.startsWith("{")) {
			try {
				parsed = JSON.parse(text);
			} catch {
				return {};
			}
		} else {
			return {};
		}
	}
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
	const reading: WeatherReading = {};
	for (const definition of WEATHER_SUB_FIELDS) {
		const raw = (parsed as Record<string, unknown>)[definition.key];
		if (typeof raw === "string" || typeof raw === "number") {
			reading[definition.key] = String(raw);
		}
	}
	return reading;
}

export function serializeWeatherReading(reading: WeatherReading): string {
	const ordered: Record<string, string> = {};
	for (const definition of WEATHER_SUB_FIELDS) {
		const value = reading[definition.key];
		if (value !== undefined) ordered[definition.key] = value;
	}
	return JSON.stringify(ordered);
}

export function formatWeatherValue(
	field: WeatherFieldConfiguration,
	key: WeatherSubFieldKey,
	raw: string,
): string {
	const definition = weatherSubFieldDefinition(key);
	if (!definition || definition.kind !== "number") return raw;
	const unit = field.subFields[key]?.unit ?? definition.defaultUnit;
	const label =
		definition.units.find((option) => option.value === unit)?.label ?? unit;
	return label === "%" ? `${raw}%` : `${raw} ${label}`;
}

// One readable line for an entry summary: each enabled sub-field that has a
// value, joined in configuration order.
export function weatherSummary(
	field: WeatherFieldConfiguration,
	value: unknown,
): string | null {
	const reading = parseWeatherReading(value);
	const parts: string[] = [];
	for (const definition of WEATHER_SUB_FIELDS) {
		if (!field.subFields[definition.key]?.enabled) continue;
		const raw = reading[definition.key];
		if (!raw) continue;
		parts.push(
			`${definition.label}: ${formatWeatherValue(field, definition.key, raw)}`,
		);
	}
	return parts.length > 0 ? parts.join(", ") : null;
}
