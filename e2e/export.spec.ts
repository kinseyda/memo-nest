import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { expect, type Page, test } from "@playwright/test";

const CRC_TABLE = (() => {
	const table = new Int32Array(256);
	for (let index = 0; index < 256; index++) {
		let value = index;
		for (let bit = 0; bit < 8; bit++) {
			value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
		}
		table[index] = value;
	}
	return table;
})();

function crc32(data: Buffer): number {
	let crc = -1;
	for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
	return (crc ^ -1) >>> 0;
}

// Reads the central directory of a ZIP the way any unzip tool would: every entry
// is located through the directory, its payload taken from the local header, and
// its checksum verified, so a passing test means a real reader can walk the
// archive back to the files inside.
function readZip(archive: Buffer): { path: string; contents: Buffer }[] {
	const eocd = archive.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
	expect(eocd).toBeGreaterThan(-1);
	const count = archive.readUInt16LE(eocd + 10);
	let cursor = archive.readUInt32LE(eocd + 16);
	const entries: { path: string; contents: Buffer }[] = [];
	for (let index = 0; index < count; index++) {
		expect(archive.readUInt32LE(cursor)).toBe(0x02014b50);
		const method = archive.readUInt16LE(cursor + 10);
		const checksum = archive.readUInt32LE(cursor + 16);
		const compressedSize = archive.readUInt32LE(cursor + 20);
		const uncompressedSize = archive.readUInt32LE(cursor + 24);
		const nameLength = archive.readUInt16LE(cursor + 28);
		const extraLength = archive.readUInt16LE(cursor + 30);
		const commentLength = archive.readUInt16LE(cursor + 32);
		const localOffset = archive.readUInt32LE(cursor + 42);
		const path = archive
			.subarray(cursor + 46, cursor + 46 + nameLength)
			.toString("utf8");

		expect(archive.readUInt32LE(localOffset)).toBe(0x04034b50);
		const localNameLength = archive.readUInt16LE(localOffset + 26);
		const localExtraLength = archive.readUInt16LE(localOffset + 28);
		const start = localOffset + 30 + localNameLength + localExtraLength;
		const payload = archive.subarray(start, start + compressedSize);
		const contents =
			method === 8 ? inflateRawSync(payload) : Buffer.from(payload);
		expect(contents.byteLength).toBe(uncompressedSize);
		expect(crc32(contents)).toBe(checksum);
		entries.push({ path, contents });

		cursor += 46 + nameLength + extraLength + commentLength;
	}
	return entries;
}

async function signIn(page: Page) {
	await page.goto("/");
	await page.fill("#email", "demo");
	await page.fill("#password", "demopassword1");
	await page.click('button[type="submit"]');
	await expect(page).toHaveURL(/\/#\/entries$/);
}

test("the data screen exports the account as a zip attachment", async ({
	page,
}) => {
	await signIn(page);

	await page.goto("/#/data");
	await page.getByRole("button", { name: "Export" }).click();

	const dialog = page.getByRole("dialog");
	await expect(dialog.getByText("JSON")).toBeVisible();

	const download = page.waitForEvent("download");
	await dialog.getByRole("button", { name: "Export" }).click();
	const file = await download;

	expect(file.suggestedFilename()).toMatch(
		/^memo-nest-export-\d{4}-\d{2}-\d{2}\.zip$/,
	);
	const path = await file.path();
	expect(path).not.toBeNull();
	// Whatever the demo account holds, every file must be readable JSON under the
	// export's single folder.
	for (const entry of readZip(readFileSync(path as string))) {
		expect(entry.path.startsWith("memo-nest/")).toBe(true);
		JSON.parse(entry.contents.toString("utf8"));
	}
});

test("the data screen exports only metadata when chosen", async ({ page }) => {
	await signIn(page);

	await page.goto("/#/data");
	await page.getByRole("button", { name: "Export" }).click();

	const dialog = page.getByRole("dialog");
	await dialog.locator("#export-scope").click();
	await page.getByRole("option", { name: "Metadata only" }).click();
	await expect(
		dialog.getByText(
			"Journal and form configurations, without any day records.",
		),
	).toBeVisible();

	const download = page.waitForEvent("download");
	await dialog.getByRole("button", { name: "Export" }).click();
	const file = await download;

	expect(file.suggestedFilename()).toMatch(
		/^memo-nest-metadata-\d{4}-\d{2}-\d{2}\.zip$/,
	);
	const path = await file.path();
	expect(path).not.toBeNull();
	// Every file must be a journal configuration and readable JSON; no day
	// record may ride along.
	for (const entry of readZip(readFileSync(path as string))) {
		expect(entry.path).toMatch(/^memo-nest\/[^/]+\/config\.json$/);
		JSON.parse(entry.contents.toString("utf8"));
	}
});
