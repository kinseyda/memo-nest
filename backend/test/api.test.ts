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

describe("production CORS", () => {
	it("allows the public site, native app origins, and extra origins, and rejects others", async () => {
		const previous = {
			nodeEnv: process.env.NODE_ENV,
			websiteDomain: process.env.SUPERTOKENS_WEBSITE_DOMAIN,
			corsOrigins: process.env.CORS_ORIGINS,
		};
		process.env.NODE_ENV = "production";
		process.env.SUPERTOKENS_WEBSITE_DOMAIN = "https://journal.example.com";
		process.env.CORS_ORIGINS = "https://extra.example.com";
		const { createApp } = await import("../src/app.js");
		const server = createApp().listen(0, "127.0.0.1");
		await new Promise<void>((resolve) => server.once("listening", resolve));
		const address = server.address();
		if (address === null || typeof address === "string") {
			throw new Error("Failed to bind CORS test server");
		}
		const url = `http://127.0.0.1:${address.port}/health`;
		try {
			for (const origin of [
				"https://journal.example.com",
				"https://extra.example.com",
				"https://localhost",
				"http://localhost",
				"capacitor://localhost",
			]) {
				const res = await fetch(url, { headers: { Origin: origin } });
				expect(res.status).toBe(200);
				expect(res.headers.get("access-control-allow-origin")).toBe(origin);
			}
			const denied = await fetch(url, {
				headers: { Origin: "https://evil.example.com" },
			});
			expect(denied.status).toBe(403);
		} finally {
			await new Promise<void>((resolve) => server.close(() => resolve()));
			if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
			else process.env.NODE_ENV = previous.nodeEnv;
			if (previous.websiteDomain === undefined)
				delete process.env.SUPERTOKENS_WEBSITE_DOMAIN;
			else process.env.SUPERTOKENS_WEBSITE_DOMAIN = previous.websiteDomain;
			if (previous.corsOrigins === undefined)
				delete process.env.CORS_ORIGINS;
			else process.env.CORS_ORIGINS = previous.corsOrigins;
		}
	});
});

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

	it("accepts POST queries carrying a large sync manifest", async () => {
		bearer = "valid.session.token";
		mockedResolveSession.mockResolvedValue(validUser);
		// Mirrors the app client: a query sent as POST must pass tRPC's method
		// check, and a manifest too large for a GET URL must still be accepted.
		const postClient = createTRPCClient<AppRouter>({
			links: [
				httpBatchLink({
					url: `${baseUrl}/trpc`,
					methodOverride: "POST",
					headers: () => ({ authorization: `Bearer ${bearer}` }),
				}),
			],
		});
		const journalId = "12345678-1234-4123-8123-123456789abc";
		const remoteManifest: Record<string, { updatedAt: number }> = {};
		for (let day = 0; day < 80; day += 1) {
			const date = new Date(Date.UTC(2026, 0, 1 + day))
				.toISOString()
				.slice(0, 10);
			remoteManifest[
				`${journalId}/${date}_12345678-1234-4123-8123-123456789abc.json`
			] = { updatedAt: 1_767_225_600_000 + day };
		}
		const result = await postClient.sync.pull.query({ remoteManifest });
		expect(Array.isArray(result.items)).toBe(true);
	});
});
