import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	isEmailResetConfigured,
	sendPasswordResetEmail,
} from "../src/email.js";

const fetchMock = vi.fn();

beforeEach(() => {
	process.env.RESEND_API_KEY = "test-key";
	process.env.EMAIL_FROM = "MemoNest <no-reply@example.com>";
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	delete process.env.RESEND_API_KEY;
	delete process.env.EMAIL_FROM;
});

describe("sendPasswordResetEmail", () => {
	it("sends a plain-text reset email through Resend", async () => {
		fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
		const link = "https://journal.example.com/#/reset-password?token=abc";
		await sendPasswordResetEmail("user@example.com", link);

		expect(fetchMock).toHaveBeenCalledOnce();
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe("https://api.resend.com/emails");
		expect(init.method).toBe("POST");
		expect(init.headers.Authorization).toBe("Bearer test-key");
		const body = JSON.parse(init.body);
		expect(body.from).toBe("MemoNest <no-reply@example.com>");
		expect(body.to).toEqual(["user@example.com"]);
		expect(body.text).toContain(link);
	});

	it("does nothing when the key or sender is missing", async () => {
		delete process.env.RESEND_API_KEY;
		expect(isEmailResetConfigured()).toBe(false);
		await sendPasswordResetEmail("user@example.com", "https://x/");
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("logs only the HTTP status on an error response", async () => {
		const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
		fetchMock.mockResolvedValue(new Response("", { status: 500 }));
		const link = "https://journal.example.com/#/reset-password?token=secret";
		await sendPasswordResetEmail("user@example.com", link);

		expect(errorLog).toHaveBeenCalledWith("[auth] Resend error: HTTP 500");
		expect(errorLog.mock.calls.flat().join(" ")).not.toContain(
			"user@example.com",
		);
		expect(errorLog.mock.calls.flat().join(" ")).not.toContain("secret");
	});
});
