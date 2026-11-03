// Quick entries record the local clock time they were captured at. The day
// record's date supplies the calendar day, so only the time of day is stored.
// Second precision keeps the value directly displayable without a time-zone
// conversion.

/** 24-hour clock time with second precision, as used by quick entries. */
export const timeOfDayPattern = "(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d";

/** Formats a Date's local clock time as HH:mm:ss. */
export function formatTimeOfDay(at: Date = new Date()): string {
	const hours = String(at.getHours()).padStart(2, "0");
	const minutes = String(at.getMinutes()).padStart(2, "0");
	const seconds = String(at.getSeconds()).padStart(2, "0");
	return `${hours}:${minutes}:${seconds}`;
}
