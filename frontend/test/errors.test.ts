import { describe, expect, it } from "vitest";
import { TRPCClientError } from "@trpc/client";
import { isNetworkFailure } from "../src/lib/errors";

describe("isNetworkFailure", () => {
	it("treats transport failures as network failures", () => {
		expect(
			isNetworkFailure(TRPCClientError.from(new TypeError("Failed to fetch"))),
		).toBe(true);
		const aborted = new Error("The operation was aborted.");
		aborted.name = "AbortError";
		expect(isNetworkFailure(TRPCClientError.from(aborted))).toBe(true);
	});

	it("does not treat a server answer or parse failure as offline", () => {
		expect(
			isNetworkFailure(
				TRPCClientError.from(new SyntaxError("Unexpected token '<'")),
			),
		).toBe(false);
		expect(
			isNetworkFailure(
				TRPCClientError.from({ error: "Request body too large." }),
			),
		).toBe(false);
	});

	it("keeps real tRPC errors and local errors out of network failures", () => {
		const trpcError = TRPCClientError.from({
			error: {
				code: -32001,
				message: "Authentication required",
				data: { code: "UNAUTHORIZED", httpStatus: 401 },
			},
		});
		expect(isNetworkFailure(trpcError)).toBe(false);
		expect(isNetworkFailure(new Error("Local store is not unlocked"))).toBe(
			false,
		);
	});
});
