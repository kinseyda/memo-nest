import { describe, expect, it } from "vitest";
import { appRouter } from "../../shared/router.js";

const demoUser = {
  iss: "http://localhost:8180/realms/memo-nest",
  aud: "memo-nest-frontend",
  sub: "user-123",
  preferred_username: "demo",
  email: "demo@memo-nest.local",
  name: "Demo User",
  exp: 1_700_000_000,
  realm_access: { roles: ["user", "offline_access"] },
};

describe("appRouter via caller", () => {
  it("greeting falls back to world without a name", async () => {
    const caller = appRouter.createCaller({ user: null });
    await expect(caller.greeting()).resolves.toEqual({ message: "Hello world" });
  });

  it("greeting uses the provided name", async () => {
    const caller = appRouter.createCaller({ user: null });
    await expect(caller.greeting({ name: "Dan" })).resolves.toEqual({
      message: "Hello Dan",
    });
  });

  it("me rejects unauthenticated callers with UNAUTHORIZED", async () => {
    const caller = appRouter.createCaller({ user: null });
    await expect(caller.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("me maps the authenticated user's claims", async () => {
    const caller = appRouter.createCaller({ user: demoUser });
    const result = await caller.me();
    expect(result).toMatchObject({
      id: "user-123",
      username: "demo",
      email: "demo@memo-nest.local",
      fullName: "Demo User",
      realmRoles: ["user", "offline_access"],
      issuer: "http://localhost:8180/realms/memo-nest",
    });
    expect(result.sessionExpiresAt).toBe(
      new Date(1_700_000_000 * 1000).toISOString()
    );
    expect(result.claims.sub).toBe("user-123");
  });
});
