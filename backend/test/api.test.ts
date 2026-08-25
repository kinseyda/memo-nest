import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTRPCClient, httpBatchLink, TRPCClientError } from "@trpc/client";
import type { AppRouter } from "../../shared/router.js";
import { startTestJwks, type TestJwks } from "./jwks-server.js";

let jwks: TestJwks;
let closeServer: () => Promise<void>;
let baseUrl: string;
let bearer: string | null = null;
let client: ReturnType<typeof createTRPCClient<AppRouter>>;

beforeAll(async () => {
  jwks = await startTestJwks();
  process.env.KEYCLOAK_ISSUER = jwks.issuer;
  process.env.KEYCLOAK_JWKS_URL = jwks.url;
  process.env.KEYCLOAK_AUDIENCE = jwks.audience;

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
        headers: () =>
          bearer ? { authorization: `Bearer ${bearer}` } : {},
      }),
    ],
  });
});

afterAll(async () => {
  await closeServer();
  await jwks.close();
});

const validClaims = () => ({
  iss: jwks.issuer,
  aud: jwks.audience,
  sub: "user-123",
  preferred_username: "demo",
  email: "demo@memo-nest.local",
  name: "Demo User",
  realm_access: { roles: ["user"] },
  exp: Math.floor(Date.now() / 1000) + 300,
  iat: Math.floor(Date.now() / 1000),
});

describe("HTTP API", () => {
  it("reports health without authentication", async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ status: "ok" });
  });

  it("serves public procedures to anonymous callers", async () => {
    await expect(client.greeting.query({ name: "Dan" })).resolves.toEqual({
      message: "Hello Dan",
    });
  });

  it("rejects me with UNAUTHORIZED when no token is sent", async () => {
    bearer = null;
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

  it("rejects me with UNAUTHORIZED for a garbage token", async () => {
    bearer = "garbage.token.value";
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

  it("returns the verified user's data for a valid token", async () => {
    const claims = validClaims();
    bearer = await jwks.sign(claims);
    const me = await client.me.query();
    expect(me).toMatchObject({
      id: "user-123",
      username: "demo",
      email: "demo@memo-nest.local",
      fullName: "Demo User",
      realmRoles: ["user"],
      issuer: jwks.issuer,
    });
    expect(me.sessionExpiresAt).toBe(
      new Date(claims.exp * 1000).toISOString()
    );
    expect(me.claims.sub).toBe("user-123");
  });
});
