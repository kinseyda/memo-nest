import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	createInvite,
	listInvites,
	releaseInviteCode,
	reserveInviteCode,
	revokeInvite,
} from "../src/inviteStore.js";

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "memonest-invites-"));
	process.env.DATA_DIR = dir;
});

afterEach(async () => {
	delete process.env.DATA_DIR;
	await rm(dir, { recursive: true, force: true });
});

describe("invite codes", () => {
	it("creates a formatted code and stores only a hash", async () => {
		const { id, code } = await createInvite("for Sam");
		expect(code).toMatch(/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/);
		expect(id).toMatch(/^[a-f0-9]{8}$/);

		const raw = await readFile(join(dir, "invites.json"), "utf8");
		expect(raw).not.toContain(code.replace(/-/g, ""));
		const parsed = JSON.parse(raw) as {
			codes: Array<{ salt: string; hash: string; note?: string }>;
		};
		expect(parsed.codes).toHaveLength(1);
		expect(parsed.codes[0].note).toBe("for Sam");
		expect(parsed.codes[0].hash).toMatch(/^[a-f0-9]{64}$/);

		const [summary] = await listInvites();
		expect(summary).toMatchObject({ id, note: "for Sam" });
		expect(summary).not.toHaveProperty("hash");
		expect(summary).not.toHaveProperty("salt");
	});

	it("reserves a code exactly once, ignoring dashes and case", async () => {
		const { code } = await createInvite();
		const noDashes = code.replace(/-/g, "").toUpperCase();
		await expect(reserveInviteCode(noDashes, "sam")).resolves.toMatchObject({
			status: "reserved",
		});
		await expect(reserveInviteCode(code, "alex")).resolves.toEqual({
			status: "used",
		});
		await expect(reserveInviteCode("", "alex")).resolves.toEqual({
			status: "invalid",
		});
		await expect(
			reserveInviteCode("0000-0000-0000", "alex"),
		).resolves.toEqual({ status: "invalid" });
	});

	it("rejects when no invite file exists", async () => {
		await expect(reserveInviteCode("abcd-ef01-2345", "sam")).resolves.toEqual(
			{ status: "invalid" },
		);
	});

	it("releases a reservation so a failed sign-up can retry", async () => {
		const { id, code } = await createInvite();
		await reserveInviteCode(code, "sam");
		await releaseInviteCode(id, "other-user");
		await expect(reserveInviteCode(code, "sam")).resolves.toEqual({
			status: "used",
		});
		await releaseInviteCode(id, "sam");
		await expect(reserveInviteCode(code, "sam")).resolves.toMatchObject({
			status: "reserved",
		});
	});

	it("revokes by id prefix and fails closed on a corrupt file", async () => {
		const { id, code } = await createInvite();
		await expect(revokeInvite("zzzz")).resolves.toBe(false);
		await expect(revokeInvite(id.slice(0, 4))).resolves.toBe(true);
		await expect(reserveInviteCode(code, "sam")).resolves.toEqual({
			status: "invalid",
		});

		await writeFile(join(dir, "invites.json"), "{not json");
		await expect(reserveInviteCode(code, "sam")).resolves.toEqual({
			status: "invalid",
		});
	});
});
