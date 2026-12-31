// Quick entries record the local clock time they were captured at. The day
// record's date supplies the calendar day, so only the time of day is stored.
// Second precision keeps the value directly displayable without a time-zone
// conversion.

/** 24-hour clock time with second precision, as used by quick entries. */
export const timeOfDayPattern = "(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d";

/** Local wall-clock reset time (HH:mm) for daily forms when none is set. */
export const DEFAULT_DAILY_RESET_TIME = "00:00";

/** 24-hour clock time without seconds, as used by the daily reset setting. */
export const dailyResetTimePattern = "(?:[01]\\d|2[0-3]):[0-5]\\d";

const dailyResetTimeRegex = new RegExp(`^${dailyResetTimePattern}$`);

/** Formats a Date's local clock time as HH:mm:ss. */
export function formatTimeOfDay(at: Date = new Date()): string {
	const hours = String(at.getHours()).padStart(2, "0");
	const minutes = String(at.getMinutes()).padStart(2, "0");
	const seconds = String(at.getSeconds()).padStart(2, "0");
	return `${hours}:${minutes}:${seconds}`;
}

/** Formats a Date's local calendar date as YYYY-MM-DD. */
export function formatDateKey(at: Date = new Date()): string {
	const yyyy = at.getFullYear();
	const mm = String(at.getMonth() + 1).padStart(2, "0");
	const dd = String(at.getDate()).padStart(2, "0");
	return `${yyyy}-${mm}-${dd}`;
}

/** Returns a valid HH:mm reset time, or midnight when the value is unusable. */
export function normalizeDailyResetTime(value: unknown): string {
	if (typeof value !== "string") return DEFAULT_DAILY_RESET_TIME;
	const trimmed = value.trim();
	return dailyResetTimeRegex.test(trimmed)
		? trimmed
		: DEFAULT_DAILY_RESET_TIME;
}

// The date a daily form belongs to at a local moment. The day boundary is the
// reset time, and a day is named for the calendar date that holds its noon:
// before a morning reset the form still belongs to yesterday, and after an
// evening reset it already belongs to tomorrow.
export function dailyFormDate(
	at: Date = new Date(),
	resetTime: string = DEFAULT_DAILY_RESET_TIME,
): string {
	const [hour, minute] = normalizeDailyResetTime(resetTime)
		.split(":")
		.map(Number);
	const resetMinutes = hour * 60 + minute;
	const nowMinutes = at.getHours() * 60 + at.getMinutes();
	let dayOffset = 0;
	if (resetMinutes <= 12 * 60) {
		if (nowMinutes < resetMinutes) dayOffset = -1;
	} else if (nowMinutes >= resetMinutes) {
		dayOffset = 1;
	}
	return formatDateKey(
		new Date(at.getFullYear(), at.getMonth(), at.getDate() + dayOffset),
	);
}

// The date daily forms belong to right now for a journal's configured reset.
export function dailyFormDateForJournal(
	journal: { dailyResetTime?: string } | null | undefined,
	at: Date = new Date(),
): string {
	return dailyFormDate(at, normalizeDailyResetTime(journal?.dailyResetTime));
}
