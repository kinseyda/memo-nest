import { afterEach, describe, expect, it, vi } from "vitest";
import {
	activeServerError,
	INVALID_SERVER_URL_ERROR,
	isCurrentServerUrl,
	isServerReachable,
	isValidServerUrl,
	normalizeServerUrl,
	SERVER_NOT_CONNECTED_ERROR,
	serverUrlError,
} from "../src/lib/serverUrl";

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("server URL validation", () => {
	it("normalizes surrounding spaces and trailing slashes", () => {
		expect(normalizeServerUrl("  https://journal.example.com///  ")).toBe(
			"https://journal.example.com",
		);
	});

	it("accepts http and https addresses", () => {
		expect(isValidServerUrl("https://journal.example.com")).toBe(true);
		expect(isValidServerUrl("https://journal.example.com")).toBe(true);
	});

	it("rejects addresses without a scheme", () => {
		expect(isValidServerUrl("journal.example.com")).toBe(false);
		expect(serverUrlError("journal.example.com")).toBe(INVALID_SERVER_URL_ERROR);
	});

	it("matches the active server after normalization", () => {
		expect(
			isCurrentServerUrl(
				"http://localhost:3000/",
				"http://localhost:3000",
			),
		).toBe(true);
		expect(
			isCurrentServerUrl("http://localhost:3001", "http://localhost:3000"),
		).toBe(false);
	});
});

describe("activeServerError", () => {
	it("passes when the form points at the active server", () => {
		expect(
			activeServerError("http://localhost:3000", "http://localhost:3000"),
		).toBeNull();
	});

	it("asks the user to connect first when the address changed", () => {
		expect(
			activeServerError("http://localhost:3001", "http://localhost:3000"),
		).toBe(SERVER_NOT_CONNECTED_ERROR);
	});

	it("reports an invalid address before asking to connect", () => {
		expect(activeServerError("not-a-url", "http://localhost:3000")).toBe(
			INVALID_SERVER_URL_ERROR,
		);
	});
});

describe("isServerReachable", () => {
	it("accepts a healthy response", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("ok", { status: 200 })),
		);
		await expect(isServerReachable("http://localhost:3000")).resolves.toBe(
			true,
		);
	});

	it("rejects an error response", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("not found", { status: 404 })),
		);
		await expect(isServerReachable("http://localhost:3000")).resolves.toBe(
			false,
		);
	});

	it("rejects a failed request", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				throw new TypeError("Failed to fetch");
			}),
		);
		await expect(isServerReachable("http://localhost:3000")).resolves.toBe(
			false,
		);
	});
});
