import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import UserMetadata from "supertokens-node/recipe/usermetadata";

// Account information (the optional email, recovery-code hashes) is stored in
// the SuperTokens core via the UserMetadata recipe, keyed by the core user id.
// The core owns auth state, so backing up the core DB keeps account data whole,
// while the JSON data directory stays purely journal content.

export interface UserAccount {
  username: string;
  email?: string;
}

// Root-level metadata keys. updateUserMetadata shallow-merges at root, so each
// key must be unique per app to avoid collisions with other metadata.
const ACCOUNT_KEY = "mn.account";
const RECOVERY_KEY = "mn.recoveryCodes";

// The index signature keeps these assignable to the recipe's JSONObject type.
interface RecoveryCodeEntry {
  salt: string;
  hash: string;
  [extra: string]: string;
}

interface RecoveryCodesStore {
  codes: RecoveryCodeEntry[];
}

async function getMetadata(userId: string): Promise<Record<string, unknown>> {
  const { metadata } = await UserMetadata.getUserMetadata(userId);
  return (metadata ?? {}) as Record<string, unknown>;
}

export async function getAccount(
  userId: string,
): Promise<UserAccount | undefined> {
  try {
    const metadata = await getMetadata(userId);
    const account = metadata[ACCOUNT_KEY];
    if (typeof account !== "object" || account === null) {
      return undefined;
    }
    const parsed = account as Partial<UserAccount>;
    if (typeof parsed.username !== "string") {
      return undefined;
    }
    return {
      username: parsed.username,
      email: typeof parsed.email === "string" ? parsed.email : undefined,
    };
  } catch {
    // Unknown user or core metadata failure: treat as no metadata.
    return undefined;
  }
}

export async function setAccount(
  userId: string,
  account: UserAccount,
): Promise<void> {
  const update: Record<string, string> = { username: account.username };
  if (account.email) {
    update.email = account.email;
  }
  await UserMetadata.updateUserMetadata(userId, { [ACCOUNT_KEY]: update });
}

// Recovery codes are random 12 hex chars, displayed as xxxx-xxxx-xxxx but
// compared dash-insensitively (typing them without dashes works).
function randomHexCode(): string {
  return randomBytes(6).toString("hex");
}

function formatCode(raw: string): string {
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

function normalizeCode(input: string): string {
  return input.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function hashCode(salt: string, code: string): string {
  return createHash("sha256").update(`${salt}::${code}`).digest("hex");
}

function constantTimeHexEquals(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, "hex");
  const bufferB = Buffer.from(b, "hex");
  return (
    bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB)
  );
}

async function readRecoveryCodes(userId: string): Promise<RecoveryCodeEntry[]> {
  try {
    const metadata = await getMetadata(userId);
    const store = metadata[RECOVERY_KEY] as RecoveryCodesStore | undefined;
    const codes = store?.codes;
    return Array.isArray(codes) ? (codes as RecoveryCodeEntry[]) : [];
  } catch {
    return [];
  }
}

async function findRecoveryCodeEntry(
  userId: string,
  code: string,
): Promise<{ entry: RecoveryCodeEntry; index: number } | undefined> {
  const normalized = normalizeCode(code);
  if (normalized.length === 0) {
    return undefined;
  }
  const entries = await readRecoveryCodes(userId);
  for (let index = 0; index < entries.length; index += 1) {
    const candidate = entries[index];
    if (constantTimeHexEquals(candidate.hash, hashCode(candidate.salt, normalized))) {
      return { entry: candidate, index };
    }
  }
  return undefined;
}

// Generates a fresh set of recovery codes, replacing any previous set, and
// returns the plaintext codes (they are shown to the user exactly once).
export async function generateRecoveryCodes(
  userId: string,
  count = 10,
): Promise<string[]> {
  const codes: string[] = [];
  const entries: RecoveryCodeEntry[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw = randomHexCode();
    codes.push(formatCode(raw));
    const salt = randomBytes(16).toString("hex");
    entries.push({ salt, hash: hashCode(salt, raw) });
  }
  await UserMetadata.updateUserMetadata(userId, {
    [RECOVERY_KEY]: { codes: entries },
  });
  return codes;
}

export async function hasRecoveryCodes(userId: string): Promise<boolean> {
  return (await readRecoveryCodes(userId)).length > 0;
}

// Non-consuming check so a wrong password policy doesn't burn a valid code.
export async function verifyRecoveryCode(
  userId: string,
  code: string,
): Promise<boolean> {
  return (await findRecoveryCodeEntry(userId, code)) !== undefined;
}

// Consumes the code (single use) after a successful password change.
export async function redeemRecoveryCode(
  userId: string,
  code: string,
): Promise<boolean> {
  const match = await findRecoveryCodeEntry(userId, code);
  if (match === undefined) {
    return false;
  }
  const entries = await readRecoveryCodes(userId);
  entries.splice(match.index, 1);
  await UserMetadata.updateUserMetadata(userId, {
    [RECOVERY_KEY]: { codes: entries },
  });
  return true;
}