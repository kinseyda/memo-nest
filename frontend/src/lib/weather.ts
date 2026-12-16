import type { Component } from "vue";
import {
	Cloud,
	CloudDrizzle,
	CloudFog,
	CloudHail,
	CloudLightning,
	CloudRain,
	CloudRainWind,
	CloudSnow,
	CloudSun,
	Sun,
	SunMedium,
	Wind,
} from "@lucide/vue";
import type {
	WeatherFieldConfiguration,
	WeatherReading,
} from "@shared/types";

// Open-Meteo needs no API key. It is asked for the base units (celsius, km/h,
// mm, hPa) and the reading is converted to each configured sub-field's unit
// here, which keeps one unit conversion path for every weather field.
const GEOCODING_ENDPOINT = "https://api.open-meteo.com/v1/forecast";

const CURRENT_PARAMS = [
	"temperature_2m",
	"apparent_temperature",
	"relative_humidity_2m",
	"weather_code",
	"surface_pressure",
	"wind_speed_10m",
	"precipitation",
].join(",");

// WMO weather interpretation codes as returned by Open-Meteo.
const WEATHER_CONDITIONS: Record<number, string> = {
	0: "Clear",
	1: "Mainly clear",
	2: "Partly cloudy",
	3: "Overcast",
	45: "Fog",
	48: "Depositing rime fog",
	51: "Light drizzle",
	53: "Moderate drizzle",
	55: "Dense drizzle",
	56: "Light freezing drizzle",
	57: "Dense freezing drizzle",
	61: "Slight rain",
	63: "Moderate rain",
	65: "Heavy rain",
	66: "Light freezing rain",
	67: "Heavy freezing rain",
	71: "Slight snow",
	73: "Moderate snow",
	75: "Heavy snow",
	77: "Snow grains",
	80: "Slight rain showers",
	81: "Moderate rain showers",
	82: "Violent rain showers",
	85: "Slight snow showers",
	86: "Heavy snow showers",
	95: "Thunderstorm",
	96: "Thunderstorm with slight hail",
	99: "Thunderstorm with heavy hail",
};

// A small icon for a conditions reading. API labels come from the table above
// and manual entries are free text, so the match looks for familiar keywords;
// the order settles mixed labels such as "Thunderstorm with slight hail".
export function weatherConditionIcon(
	condition: string | undefined,
): Component | null {
	const text = condition?.trim().toLowerCase() ?? "";
	if (!text) return null;
	if (text.includes("thunder") || text.includes("storm")) {
		return CloudLightning;
	}
	if (text.includes("hail")) return CloudHail;
	if (text.includes("snow") || text.includes("sleet")) return CloudSnow;
	if (text.includes("drizzle")) return CloudDrizzle;
	if (text.includes("shower")) return CloudRainWind;
	if (text.includes("rain")) return CloudRain;
	if (text.includes("fog") || text.includes("mist") || text.includes("haze")) {
		return CloudFog;
	}
	if (text.includes("wind") || text.includes("breeze") || text.includes("gale")) {
		return Wind;
	}
	if (text.includes("overcast")) return Cloud;
	if (text.includes("partly") || text.includes("scattered")) return CloudSun;
	if (text.includes("cloud")) return Cloud;
	if (text.includes("clear") || text.includes("sun") || text.includes("fair")) {
		return text.includes("mainly") || text.includes("mostly")
			? SunMedium
			: Sun;
	}
	return Cloud;
}

interface CurrentWeatherResponse {
	current?: {
		temperature_2m?: number;
		apparent_temperature?: number;
		relative_humidity_2m?: number;
		weather_code?: number;
		surface_pressure?: number;
		wind_speed_10m?: number;
		precipitation?: number;
	};
}

function round(value: number, digits: number): string {
	const factor = 10 ** digits;
	return String(Math.round(value * factor) / factor);
}

function currentPosition(): Promise<GeolocationPosition> {
	return new Promise((resolve, reject) => {
		if (typeof navigator === "undefined" || !navigator.geolocation) {
			reject(new Error("Location is not available on this device."));
			return;
		}
		navigator.geolocation.getCurrentPosition(resolve, (error) => {
			if (error.code === error.PERMISSION_DENIED) {
				reject(
					new Error(
						"Location permission is needed to fetch the current weather.",
					),
				);
			} else if (error.code === error.POSITION_UNAVAILABLE) {
				reject(new Error("The current location could not be determined."));
			} else if (error.code === error.TIMEOUT) {
				reject(new Error("Finding the current location timed out."));
			} else {
				reject(new Error("The current location could not be determined."));
			}
		}, { timeout: 15000, maximumAge: 300000 });
	});
}

export async function fetchCurrentWeather(
	field: WeatherFieldConfiguration,
): Promise<WeatherReading> {
	const position = await currentPosition();
	const { latitude, longitude } = position.coords;
	const url = new URL(GEOCODING_ENDPOINT);
	url.searchParams.set("latitude", latitude.toFixed(4));
	url.searchParams.set("longitude", longitude.toFixed(4));
	url.searchParams.set("current", CURRENT_PARAMS);
	url.searchParams.set("temperature_unit", "celsius");
	url.searchParams.set("wind_speed_unit", "kmh");
	url.searchParams.set("precipitation_unit", "mm");
	url.searchParams.set("timezone", "auto");

	const response = await fetch(url);
	if (!response.ok) {
		throw new Error("The weather service could not be reached.");
	}
	const payload = (await response.json()) as CurrentWeatherResponse;
	const current = payload.current;
	if (!current) {
		throw new Error("The weather service returned no current weather.");
	}

	const reading: WeatherReading = {};
	const subFields = field.subFields;

	const temperatureUnit = subFields.temperature?.unit ?? "c";
	const convertTemperature = (celsius: number) =>
		temperatureUnit === "f" ? celsius * (9 / 5) + 32 : celsius;

	if (subFields.temperature?.enabled && current.temperature_2m != null) {
		reading.temperature = round(
			convertTemperature(current.temperature_2m),
			1,
		);
	}
	if (subFields.feelsLike?.enabled && current.apparent_temperature != null) {
		reading.feelsLike = round(
			convertTemperature(current.apparent_temperature),
			1,
		);
	}
	if (subFields.conditions?.enabled && current.weather_code != null) {
		reading.conditions =
			WEATHER_CONDITIONS[current.weather_code] ?? "Unknown";
	}
	if (subFields.humidity?.enabled && current.relative_humidity_2m != null) {
		reading.humidity = round(current.relative_humidity_2m, 0);
	}
	if (subFields.wind?.enabled && current.wind_speed_10m != null) {
		const unit = subFields.wind.unit;
		const kmh = current.wind_speed_10m;
		const converted =
			unit === "mph" ? kmh / 1.609344 : unit === "ms" ? kmh / 3.6 : kmh;
		reading.wind = round(converted, 1);
	}
	if (subFields.pressure?.enabled && current.surface_pressure != null) {
		const unit = subFields.pressure.unit;
		const hpa = current.surface_pressure;
		if (unit === "kpa") {
			reading.pressure = round(hpa / 10, 1);
		} else if (unit === "inhg") {
			reading.pressure = round(hpa * 0.02953, 2);
		} else {
			reading.pressure = round(hpa, 0);
		}
	}
	if (
		subFields.precipitation?.enabled &&
		current.precipitation != null
	) {
		const unit = subFields.precipitation.unit;
		const mm = current.precipitation;
		reading.precipitation =
			unit === "in" ? round(mm / 25.4, 2) : round(mm, 1);
	}

	return reading;
}
