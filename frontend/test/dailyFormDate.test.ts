import { describe, expect, it } from "vitest";
import {
	DEFAULT_DAILY_RESET_TIME,
	dailyFormDate,
	normalizeDailyResetTime,
} from "../../shared/time";

describe("dailyFormDate", () => {
	it("keeps the calendar day at the midnight reset", () => {
		expect(
			dailyFormDate(
				new Date(2026, 0, 2, 1, 5),
				DEFAULT_DAILY_RESET_TIME,
			),
		).toBe("2026-01-02");
		expect(
			dailyFormDate(
				new Date(2026, 0, 2, 23, 5),
				DEFAULT_DAILY_RESET_TIME,
			),
		).toBe("2026-01-02");
	});

	it("keeps late-night entries on the previous day for a morning reset", () => {
		expect(dailyFormDate(new Date(2026, 0, 2, 1, 5), "02:00")).toBe(
			"2026-01-01",
		);
		expect(dailyFormDate(new Date(2026, 0, 2, 2, 0), "02:00")).toBe(
			"2026-01-02",
		);
	});

	it("moves evening entries to the next day for a late reset", () => {
		expect(dailyFormDate(new Date(2026, 0, 2, 23, 5), "22:00")).toBe(
			"2026-01-03",
		);
		expect(dailyFormDate(new Date(2026, 0, 2, 21, 59), "22:00")).toBe(
			"2026-01-02",
		);
	});

	it("treats noon itself as the day boundary for a midday reset", () => {
		expect(dailyFormDate(new Date(2026, 0, 2, 11, 59), "12:00")).toBe(
			"2026-01-01",
		);
		expect(dailyFormDate(new Date(2026, 0, 2, 12, 0), "12:00")).toBe(
			"2026-01-02",
		);
	});

	it("crosses month and year boundaries", () => {
		expect(dailyFormDate(new Date(2026, 0, 1, 1, 0), "02:00")).toBe(
			"2025-12-31",
		);
		expect(dailyFormDate(new Date(2026, 11, 31, 23, 0), "22:00")).toBe(
			"2027-01-01",
		);
	});

	it("falls back to midnight for an unusable reset time", () => {
		expect(normalizeDailyResetTime("")).toBe("00:00");
		expect(normalizeDailyResetTime("25:00")).toBe("00:00");
		expect(dailyFormDate(new Date(2026, 0, 2, 1, 5), "nope")).toBe(
			"2026-01-02",
		);
	});
});
