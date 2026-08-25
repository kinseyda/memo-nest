import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestJwks, type TestJwks } from "./jwks-server.js";

let jwks: TestJwks;
let verifyAccessToken: (token: string) => Promise<Record<string, unknown> & { sub: string }>;

beforeAll(async () => {
  jwks = await startTestJwks();
  process.env.KEYCLOAK_ISSUER = jwks.issuer;
  process.env.KEYCLOAK_JWKS_URL = jwks.url;
  process.env.KEYCLOAK_AUDIENCE = jwks.audience;
  ({ verifyAccessToken } = await import("../src/auth.js"));
});

afterAll(async () => {
  await jwks.close();
});

const baseClaims = () => ({
  iss: jwks.issuer,
  aud: jwks.audience,
  sub: "user-123",
  preferred_username: "demo",
  exp: Math.floor(Date.now() / 1000) + 300,
  iat: Math.floor(Date.now() / 1000),
});

describe("verifyAccessToken", () => {
  it("accepts a valid token and returns its claims", async () => {
    const token = await jwks.sign(baseClaims());
    const payload = await verifyAccessToken(token);
    expect(payload.sub).toBe("user-123");
    expect(payload.preferred_username).toBe("demo");
  });

  it("rejects a token from the wrong issuer", async () => {
    const token = await jwks.sign({ ...baseClaims(), iss: "http://evil.example" });
    await expect(verifyAccessToken(token)).rejects.toThrow(/iss/);
  });

  it("rejects a token with the wrong audience", async () => {
    const token = await jwks.sign({ ...baseClaims(), aud: "other-client" });
    await expect(verifyAccessToken(token)).rejects.toThrow();
  });

  it("rejects an expired token", async () => {
    const token = await jwks.sign({
      ...baseClaims(),
      iat: Math.floor(Date.now() / 1000) - 600,
      exp: Math.floor(Date.now() / 1000) - 300,
    });
    await expect(verifyAccessToken(token)).rejects.toThrow(/exp/);
  });

  it("rejects a token signed by an unknown key", async () => {
    const rogue = await startTestJwks({ issuer: jwks.issuer, audience: jwks.audience });
    try {
      const token = await rogue.sign(baseClaims());
      await expect(verifyAccessToken(token)).rejects.toThrow();
    } finally {
      await rogue.close();
    }
  });

  it("rejects garbage input", async () => {
    await expect(verifyAccessToken("not-a-jwt")).rejects.toThrow();
  });
});
