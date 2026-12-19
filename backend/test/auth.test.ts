import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getSession: vi.fn(),
	getUser: vi.fn(),
	getAccount: vi.fn(),
}));

vi.mock("supertokens-node/recipe/session", () => ({
	__esModule: true,
	default: { getSession: mocks.getSession },
}));

vi.mock("supertokens-node", () => ({
	__esModule: true,
	default: { init: vi.fn() },
	getUser: mocks.getUser,
	listUsersByAccountInfo: vi.fn(),
}));

vi.mock("../src/userStore.js", () => ({
	__esModule: true,
	getAccount: mocks.getAccount,
	setAccount: vi.fn(),
}));

const { resolveSession } = await import("../src/auth.js");

const expressRequest = () => ({});

describe("resolveSession", () => {
	beforeEach(() => {
		mocks.getSession.mockReset();
		mocks.getUser.mockReset();
		mocks.getAccount.mockReset();
	});

	it("returns null when no session exists", async () => {
		mocks.getSession.mockResolvedValue(undefined);
		const user = await resolveSession(expressRequest() as any, {} as any);
		expect(user).toBeNull();
	});

	it("returns null when session resolution throws", async () => {
		mocks.getSession.mockRejectedValue(new Error("invalid token"));
		const user = await resolveSession(expressRequest() as any, {} as any);
		expect(user).toBeNull();
	});

	it("returns { sub } when the recipe user cannot be loaded", async () => {
		mocks.getSession.mockResolvedValue({ getUserId: () => "user-123" });
		mocks.getUser.mockRejectedValue(new Error("core unreachable"));
		const user = await resolveSession(expressRequest() as any, {} as any);
		expect(user).toEqual({ sub: "user-123" });
	});

	it("maps the user's username and real email from account metadata", async () => {
		mocks.getSession.mockResolvedValue({ getUserId: () => "user-123" });
		mocks.getUser.mockResolvedValue({
			loginMethods: [
				{ recipeId: "emailpassword", email: "demo", verified: true },
			],
		});
		mocks.getAccount.mockResolvedValue({
			username: "demo",
			email: "demo@memo-nest.local",
		});
		const user = await resolveSession(expressRequest() as any, {} as any);
		expect(user).toEqual({
			sub: "user-123",
			username: "demo",
			email: "demo@memo-nest.local",
			email_verified: true,
		});
		expect(mocks.getSession).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			{ sessionRequired: false, checkDatabase: true },
		);
	});

	it("maps only the username for accounts without an email", async () => {
		mocks.getSession.mockResolvedValue({ getUserId: () => "user-123" });
		mocks.getUser.mockResolvedValue({
			loginMethods: [
				{ recipeId: "emailpassword", email: "demo", verified: true },
			],
		});
		mocks.getAccount.mockResolvedValue({ username: "demo" });
		const user = await resolveSession(expressRequest() as any, {} as any);
		expect(user).toEqual({ sub: "user-123", username: "demo" });
	});
});
