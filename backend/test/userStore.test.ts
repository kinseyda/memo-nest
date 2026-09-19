import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUserMetadata: vi.fn(),
  updateUserMetadata: vi.fn(),
}));

vi.mock("supertokens-node/recipe/usermetadata", () => ({
  __esModule: true,
  default: {
    getUserMetadata: mocks.getUserMetadata,
    updateUserMetadata: mocks.updateUserMetadata,
  },
}));

const {
  generateRecoveryCodes,
  getAccount,
  hasRecoveryCodes,
  redeemRecoveryCode,
  setAccount,
  verifyRecoveryCode,
} = await import("../src/userStore.js");

// In-memory stand-in for the core's user_metadata table, mirroring the
// root-level shallow-merge (and null-delete) semantics of updateUserMetadata.
let store: Record<string, Record<string, unknown>>;

beforeEach(() => {
  store = {};
  mocks.getUserMetadata.mockImplementation(async (userId: string) => ({
    status: "OK",
    metadata: store[userId] ?? {},
  }));
  mocks.updateUserMetadata.mockImplementation(
    async (userId: string, metadataUpdate: Record<string, unknown>) => {
      const current = store[userId] ?? {};
      const merged: Record<string, unknown> = { ...current };
      for (const [key, value] of Object.entries(metadataUpdate)) {
        if (value === null) {
          delete merged[key];
        } else {
          merged[key] = value;
        }
      }
      store[userId] = merged;
      return { status: "OK", metadata: merged };
    },
  );
  mocks.getUserMetadata.mockClear();
  mocks.updateUserMetadata.mockClear();
});

const accountByKey = (userId: string, key: string) =>
  (store[userId]?.[key] ?? null) as unknown;

describe("account metadata", () => {
  it("stores and reads an account with an email", async () => {
    await setAccount("user-1", {
      username: "demo",
      email: "demo@memo-nest.local",
    });
    await expect(getAccount("user-1")).resolves.toEqual({
      username: "demo",
      email: "demo@memo-nest.local",
    });
  });

  it("stores an account without an email", async () => {
    await setAccount("user-1", { username: "demo" });
    await expect(getAccount("user-1")).resolves.toEqual({ username: "demo" });
  });

  it("returns undefined for a user without metadata", async () => {
    await expect(getAccount("nobody")).resolves.toBeUndefined();
  });
});

describe("recovery codes", () => {
  it("returns formatted one-time codes and stores only hashes", async () => {
    const codes = await generateRecoveryCodes("user-1", 10);
    expect(codes).toHaveLength(10);
    for (const code of codes) {
      expect(code).toMatch(/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/);
    }
    const stored = accountByKey("user-1", "mn.recoveryCodes") as {
      codes: Array<{ salt: string; hash: string }>;
    };
    expect(stored.codes).toHaveLength(10);
    for (const entry of stored.codes) {
      expect(entry.salt).toMatch(/^[a-f0-9]{32}$/);
      expect(entry.hash).toMatch(/^[a-f0-9]{64}$/);
      // Plaintext codes must never be persisted.
      expect(codes.join(" ")).not.toContain(entry.hash);
    }
  });

  it("hasRecoveryCodes reflects whether a set exists", async () => {
    await expect(hasRecoveryCodes("user-1")).resolves.toBe(false);
    await generateRecoveryCodes("user-1", 3);
    await expect(hasRecoveryCodes("user-1")).resolves.toBe(true);
  });

  it("verifies a matching code and rejects wrong ones", async () => {
    const [code] = await generateRecoveryCodes("user-1", 2);
    await expect(verifyRecoveryCode("user-1", code)).resolves.toBe(true);
    await expect(verifyRecoveryCode("user-1", "0000-0000-0000")).resolves.toBe(
      false,
    );
    await expect(verifyRecoveryCode("user-1", "")).resolves.toBe(false);
    // Codes are random hex, so the last character may already be an "f";
    // force a guaranteed-different last character instead of assuming it is.
    const alteredLast = code.slice(0, -1) + (code.slice(-1) === "a" ? "b" : "a");
    await expect(verifyRecoveryCode("user-1", alteredLast)).resolves.toBe(false);
  });

  it("redeems a code exactly once and ignores dashes and case", async () => {
    const [code] = await generateRecoveryCodes("user-1", 2);
    const noDashes = code.replace(/-/g, "").toUpperCase();
    await expect(redeemRecoveryCode("user-1", noDashes)).resolves.toBe(true);
    await expect(redeemRecoveryCode("user-1", code)).resolves.toBe(false);
    await expect(verifyRecoveryCode("user-1", noDashes)).resolves.toBe(false);
  });

  it("verifying consumes nothing", async () => {
    const [code] = await generateRecoveryCodes("user-1", 2);
    await expect(verifyRecoveryCode("user-1", code)).resolves.toBe(true);
    await expect(verifyRecoveryCode("user-1", code)).resolves.toBe(true);
  });
});