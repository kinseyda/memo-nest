import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { dataDir } from "./fsStore.js";

// Invite codes gate sign-up on servers that do not accept open registrations.
// Only someone with shell access creates them (see inviteCli.ts), so there is
// no HTTP surface for managing codes. The list lives next to the journal data
// as salted hashes; the plaintext code is shown once when it is created.

export interface InviteRecord {
	id: string;
	salt: string;
	hash: string;
	note?: string;
	createdAt: string;
	usedAt?: string;
	usedByUsername?: string;
	[extra: string]: string | undefined;
}

interface InviteStore {
	codes: InviteRecord[];
}

export interface InviteSummary {
	id: string;
	note?: string;
	createdAt: string;
	usedAt?: string;
	usedByUsername?: string;
}

export type ReserveInviteResult =
	| { status: "reserved"; id: string }
	| { status: "used" }
	| { status: "invalid" };

// Codes use the recovery-code format, xxxx-xxxx-xxxx, and are compared
// dash-insensitively so typing them without dashes works.
function normalizeCode(input: string): string {
	return input
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]/g, "");
}

function hashCode(salt: string, code: string): string {
	return createHash("sha256").update(`${salt}::${code}`).digest("hex");
}

function constantTimeHexEquals(a: string, b: string): boolean {
	const bufferA = Buffer.from(a, "hex");
	const bufferB = Buffer.from(b, "hex");
	return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
}

function inviteFile(): string {
	return join(dataDir(), "invites.json");
}

function isEnoent(error: unknown): boolean {
	return (
		error instanceof Error &&
		"code" in error &&
		(error as NodeJS.ErrnoException).code === "ENOENT"
	);
}

// A missing file means no codes have been created yet. A corrupt file throws so
// callers deny sign-up instead of guessing.
async function readInvites(): Promise<InviteRecord[]> {
	let raw: string;
	try {
		raw = await readFile(inviteFile(), "utf8");
	} catch (error) {
		if (isEnoent(error)) {
			return [];
		}
		throw error;
	}
	const parsed = JSON.parse(raw) as Partial<InviteStore>;
	return Array.isArray(parsed.codes) ? (parsed.codes as InviteRecord[]) : [];
}

// Write to a temp file and rename so a crash never leaves a half-written list.
async function writeInvites(codes: InviteRecord[]): Promise<void> {
	const file = inviteFile();
	await mkdir(dirname(file), { recursive: true });
	const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
	await writeFile(temp, JSON.stringify({ codes }, null, 2), { mode: 0o600 });
	await rename(temp, file);
}

// Serializes read-modify-write cycles in this process so two simultaneous
// sign-ups cannot both reserve the same single-use code.
let mutationQueue: Promise<unknown> = Promise.resolve();

function serialize<T>(operation: () => Promise<T>): Promise<T> {
	const next = mutationQueue.then(operation, operation);
	mutationQueue = next.then(
		() => undefined,
		() => undefined,
	);
	return next;
}

export async function createInvite(
	note?: string,
): Promise<{ id: string; code: string }> {
	const raw = randomBytes(6).toString("hex");
	const salt = randomBytes(16).toString("hex");
	const hash = hashCode(salt, raw);
	const record: InviteRecord = {
		id: hash.slice(0, 8),
		salt,
		hash,
		createdAt: new Date().toISOString(),
	};
	const trimmedNote = note?.trim();
	if (trimmedNote) {
		record.note = trimmedNote;
	}
	await serialize(async () => {
		const codes = await readInvites();
		codes.push(record);
		await writeInvites(codes);
	});
	const code = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
	return { id: record.id, code };
}

// Never returns hashes or salts: the list is for spotting unused or leaked
// codes by id.
export async function listInvites(): Promise<InviteSummary[]> {
	const codes = await readInvites();
	return codes.map((record) => ({
		id: record.id,
		note: record.note,
		createdAt: record.createdAt,
		usedAt: record.usedAt,
		usedByUsername: record.usedByUsername,
	}));
}

// Marks a code as used for the given username and returns its id, or says why
// it could not be used. Sign-up reserves the code before creating the account
// so two requests cannot spend the same code, and releases it on failure.
export async function reserveInviteCode(
	code: string,
	username: string,
): Promise<ReserveInviteResult> {
	const normalized = normalizeCode(code);
	if (normalized.length === 0) {
		return { status: "invalid" };
	}
	return serialize(async () => {
		let codes: InviteRecord[];
		try {
			codes = await readInvites();
		} catch (error) {
			console.error("[invite] Could not read invite codes:", error);
			return { status: "invalid" };
		}
		let match: InviteRecord | undefined;
		let usedMatch: InviteRecord | undefined;
		for (const candidate of codes) {
			if (
				constantTimeHexEquals(
					candidate.hash,
					hashCode(candidate.salt, normalized),
				)
			) {
				if (candidate.usedAt === undefined) {
					match = candidate;
				} else {
					usedMatch = candidate;
				}
			}
		}
		if (!match) {
			return usedMatch ? { status: "used" } : { status: "invalid" };
		}
		match.usedAt = new Date().toISOString();
		match.usedByUsername = username;
		await writeInvites(codes);
		return { status: "reserved", id: match.id };
	});
}

// Undoes a reservation when the account could not be created, so a typo in
// another field does not burn the invite. Only the holder of the reservation
// can release it.
export async function releaseInviteCode(
	id: string,
	username: string,
): Promise<void> {
	await serialize(async () => {
		const codes = await readInvites();
		const match = codes.find(
			(candidate) =>
				candidate.id === id && candidate.usedByUsername === username,
		);
		if (!match) {
			return;
		}
		delete match.usedAt;
		delete match.usedByUsername;
		await writeInvites(codes);
	});
}

// Removes a code by full id or unique id prefix.
export async function revokeInvite(idOrPrefix: string): Promise<boolean> {
	const wanted = idOrPrefix.trim().toLowerCase();
	if (wanted.length === 0) {
		return false;
	}
	return serialize(async () => {
		const codes = await readInvites();
		const remaining = codes.filter(
			(candidate) => !candidate.id.toLowerCase().startsWith(wanted),
		);
		if (remaining.length === codes.length) {
			return false;
		}
		await writeInvites(remaining);
		return true;
	});
}
