import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTRPCClient, httpBatchLink, TRPCClientError } from "@trpc/client";
import type { AppRouter } from "../../shared/router.js";

vi.mock("../src/auth.js", () => ({
	initAuth: () => {},
	authMiddleware: () => (_req: any, _res: any, next: any) => next(),
	authErrorHandler: () => (_err: any, _req: any, _res: any, next: any) =>
		next(),
	resolveSession: vi.fn(),
	seedDemoUser: vi.fn(),
}));

const { resolveSession } = await import("../src/auth.js");
const mockedResolveSession = vi.mocked(resolveSession);

let closeServer: () => Promise<void>;
let baseUrl: string;
let bearer: string | null = null;
let client: ReturnType<typeof createTRPCClient<AppRouter>>;

beforeAll(async () => {
	const { createApp } = await import("../src/app.js");
	const server = createApp().listen(0, "127.0.0.1");
	await new Promise<void>((resolve) => server.once("listening", resolve));
	const address = server.address();
	if (address === null || typeof address === "string") {
		throw new Error("Failed to bind test server");
	}
	baseUrl = `http://127.0.0.1:${address.port}`;
	closeServer = () => new Promise((resolve) => server.close(() => resolve()));

	client = createTRPCClient<AppRouter>({
		links: [
			httpBatchLink({
				url: `${baseUrl}/trpc`,
				headers: () => (bearer ? { authorization: `Bearer ${bearer}` } : {}),
			}),
		],
	});
});

afterAll(async () => {
	await closeServer();
});

const validUser = {
	sub: "user-123",
	username: "demo",
	email: "demo@memo-nest.local",
	email_verified: true,
};

describe("HTTP API", () => {
	it("reports health without authentication and hides Express", async () => {
		const res = await fetch(`${baseUrl}/health`);
		expect(res.status).toBe(200);
		expect(res.headers.get("x-powered-by")).toBeNull();
		await expect(res.json()).resolves.toEqual({ status: "ok" });
	});

	it("rejects a tRPC body larger than 2 MB with 413", async () => {
		const res = await fetch(`${baseUrl}/trpc/greeting`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name: "a".repeat(2 * 1024 * 1024) }),
		});
		expect(res.status).toBe(413);
	});

	it("serves public procedures to anonymous callers", async () => {
		await expect(client.greeting.query({ name: "Dan" })).resolves.toEqual({
			message: "Hello Dan",
		});
	});

	it("rejects me with UNAUTHORIZED when no session exists", async () => {
		bearer = null;
		mockedResolveSession.mockResolvedValue(null);
		try {
			await client.me.query();
			expect.unreachable("expected me to fail");
		} catch (err) {
			expect(err).toBeInstanceOf(TRPCClientError);
			if (err instanceof TRPCClientError) {
				const data = err.data as { code?: string; httpStatus?: number };
				expect(data.code).toBe("UNAUTHORIZED");
				expect(data.httpStatus).toBe(401);
			}
		}
	});

	it("rejects me with UNAUTHORIZED for an invalid token", async () => {
		bearer = "garbage.token.value";
		mockedResolveSession.mockResolvedValue(null);
		try {
			await client.me.query();
			expect.unreachable("expected me to fail");
		} catch (err) {
			if (err instanceof TRPCClientError) {
				const data = err.data as { code?: string; httpStatus?: number };
				expect(data.code).toBe("UNAUTHORIZED");
				expect(data.httpStatus).toBe(401);
			} else {
				throw err;
			}
		}
	});

	it("returns the session user's data for a valid session", async () => {
		bearer = "valid.session.token";
		mockedResolveSession.mockResolvedValue(validUser);
		const me = await client.me.query();
		expect(me).toMatchObject({
			id: "user-123",
			username: "demo",
			email: "demo@memo-nest.local",
			fullName: null,
		});
		expect(me.claims.sub).toBe("user-123");
	});
});
