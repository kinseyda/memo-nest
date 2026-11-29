import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { APP_ID, adb } from "./emulator.mjs";
import {
	buttonLabels,
	hasText,
	nativeTree,
	openApp,
	tap,
	tapText,
	typeText,
	waitForNativeDialog,
} from "./driver.mjs";
import { DEVICE_PIN } from "./emulator.mjs";

/**
 * These run against a real Android build in an emulator: the APK is installed,
 * the WebView is driven over CDP, and every touch goes through the platform's
 * input pipeline. What is covered here is native-only behaviour the web suite
 * cannot reach - the on-device store, the Online/Offline choice, Android's back
 * button, and the OS view tree.
 *
 * Every test clears the app's data first, so each one starts from a fresh
 * install unless it is specifically about persistence.
 */

async function signInOnline(
	page,
	{ username = "demo", password = "demopassword1" } = {},
) {
	await tapText(page, "Online");
	await typeText(page, "#email", username);
	await typeText(page, "#password", password);
	await tapText(page, "Sign in");
}

async function expectSignedIn(page) {
	try {
		await page.waitForFunction(() => location.hash.startsWith("#/entries"), {
			timeout: 30_000,
		});
		// Read the reported state rather than scanning for a word in the rendered
		// label, so this stays a check on the sync actually settling instead of a
		// check on how the state happens to be worded.
		await page.waitForFunction(
			() =>
				document.querySelector("[data-sync-status]")?.dataset.syncStatus !==
				"syncing",
			{ timeout: 30_000 },
		);
	} catch (error) {
		throw new Error(`${error.message}\n${await describePage(page)}`);
	}
}

async function signInAndLand(page, options) {
	await signInOnline(page, options);
	await expectSignedIn(page);
}

/** A snapshot of the app, so a failure says what was actually on screen. */
async function describePage(page) {
	return page
		.evaluate(() => ({
			url: location.href,
			buttons: [...document.querySelectorAll("button")].map((b) =>
				b.textContent.trim(),
			),
			inputs: [...document.querySelectorAll("input")].map((i) => ({
				id: i.id,
				value: i.value,
			})),
			text: document.body.innerText.slice(0, 400),
		}))
		.then((s) => JSON.stringify(s, null, 1));
}

/** Runs a body, and re-throws any failure with the app state attached. */
async function withState(page, what, body) {
	try {
		return await body();
	} catch (error) {
		throw new Error(
			`${what} failed: ${error.message}\n${await describePage(page)}`,
		);
	}
}

describe("Android build", () => {
	it("launches into the native sign-in screen with an Online/Offline choice", async () => {
		const { browser, page } = await openApp({ selector: "#email" });
		try {
			assert.match(page.url(), /#\/sign-in$/);

			// The toggle and the server address field are native-only: the web
			// client renders neither, so their presence is what marks this as a
			// device build rather than a browser.
			const labels = await buttonLabels(page);
			assert.ok(labels.includes("Online"), "expected an Online toggle");
			assert.ok(labels.includes("Offline"), "expected an Offline toggle");

			const fields = await page.$$eval("input", (els) => els.map((e) => e.id));
			assert.ok(
				fields.includes("server-url"),
				"native builds expose a server address field",
			);
		} finally {
			await browser.disconnect();
		}
	});

	it("bakes an emulator-reachable backend URL into the bundle", async () => {
		const { browser, page } = await openApp({ selector: "#server-url" });
		try {
			// 10.0.2.2 is the emulator's alias for the host loopback. Asserting it
			// here catches a build that silently picked a LAN IP up from
			// .env.android, which would leave the device unable to reach the
			// test backend on any other machine.
			const value = await page.$eval("#server-url", (e) => e.value);
			assert.match(value, /^http:\/\/(10\.0\.2\.2|localhost):3000$/);
		} finally {
			await browser.disconnect();
		}
	});

	it("signs in against the host backend and shows the journals screen", async () => {
		const { browser, page } = await openApp({ selector: "#email" });
		try {
			await withState(page, "sign in", async () => {
				await signInOnline(page);
				await expectSignedIn(page);
			});
			assert.equal(page.url(), "https://localhost/#/entries");
			assert.ok(await hasText(page, "Journals"));
		} finally {
			await browser.disconnect();
		}
	});

	it("rejects wrong credentials without leaving the sign-in screen", async () => {
		const { browser, page } = await openApp({ selector: "#email" });
		try {
			await withState(page, "bad sign-in", async () => {
				await signInOnline(page, { password: "definitely-wrong" });
				await page.waitForFunction(
					() => /wrong email or password/i.test(document.body.innerText),
					{ timeout: 30_000 },
				);
			});
			assert.match(page.url(), /#\/sign-in$/);
		} finally {
			await browser.disconnect();
		}
	});

	it("writes the journal store into the app's private data dir", async () => {
		const { browser, page } = await openApp({ selector: "#email" });
		try {
			await withState(page, "sign in", async () => {
				await signInOnline(page);
				await expectSignedIn(page);
			});

			// A native build mirrors the server layout under
			// files/memonest/<userId>/<journalId>/. The web build has no
			// on-device store at all, so an envelope appearing here proves the
			// device is doing the reads and writes rather than the server.
			//
			// Capacitor maps Directory.Data to the app's private files dir, which
			// only the app's uid can read, so this is read with `run-as` (the
			// debug build is debuggable) rather than through the shell.
			const listing = await adb([
				"shell",
				"run-as",
				APP_ID,
				"find",
				"files/memonest",
				"-name",
				"*.json",
				"-type",
				"f",
			]);
			assert.match(
				listing,
				/files\/memonest\/[^/]+\/[^/]+\/config\.json/,
				`expected an on-device store, got: ${listing}`,
			);
		} finally {
			await browser.disconnect();
		}
	});

	it("remembers the account across a full app restart", async () => {
		const first = await openApp({ selector: "#email" });
		try {
			await withState(first.page, "sign in", async () => {
				await signInOnline(first.page);
				await expectSignedIn(first.page);
			});
		} finally {
			await first.browser.disconnect();
		}

		// force-stop is a real process death, so anything that survives was
		// persisted by the app rather than held in the WebView. A device that
		// still knows the user is deliberately *not* let straight back in: it
		// offers the device unlock, because a journal needs the owner present.
		const second = await openApp({ clear: false, selector: "body" });
		try {
			await withState(second.page, "restart", async () => {
				await second.page.waitForFunction(
					() => document.body.innerText.includes("Welcome back"),
					{ timeout: 45_000 },
				);
			});
			assert.ok(
				await hasText(second.page, "demo"),
				"the account should be remembered by name",
			);
			assert.ok(
				await hasText(second.page, "Unlock offline"),
				"re-entry should be gated behind the device, not automatic",
			);
		} finally {
			await second.browser.disconnect();
		}
	});

	it("unlocks the journal with the Android device credential", async () => {
		const first = await openApp({ selector: "#email" });
		try {
			await withState(first.page, "sign in", async () => {
				await signInOnline(first.page);
				await expectSignedIn(first.page);
			});
		} finally {
			await first.browser.disconnect();
		}

		const second = await openApp({ clear: false, selector: "body" });
		try {
			// Tapping Unlock offline raises a real Android credential dialog. It is
			// system UI, so it is absent from the DOM entirely and can only be
			// driven through adb - which is the whole point of running on a device.
			await withState(second.page, "unlock", async () => {
				await second.page.waitForFunction(
					() => document.body.innerText.includes("Welcome back"),
					{ timeout: 45_000 },
				);
				await tapText(second.page, "Unlock offline");
				await waitForNativeDialog(/Unlock MemoNest/);
			});

			await adb(["shell", "input", "text", DEVICE_PIN]);
			await adb(["shell", "input", "keyevent", "66"]);

			await withState(second.page, "post-unlock", async () => {
				await second.page.waitForFunction(
					() => location.hash.startsWith("#/entries"),
					{ timeout: 30_000 },
				);
			});
			assert.ok(await hasText(second.page, "Journals"));
			// The unlock is a local one: the device opens the journal it holds and
			// offers to sign in separately, rather than pretending to be synced.
			assert.ok(await hasText(second.page, "Sign in to sync"));
		} finally {
			await second.browser.disconnect();
		}
	});

	it("uses the Android back button to pop navigation", async () => {
		const { browser, page } = await openApp({ selector: "#email" });
		try {
			await withState(page, "sign in", async () => {
				await signInOnline(page);
				await expectSignedIn(page);
			});

			// Descend into a journal by creating one and opening it, since the list
			// is empty on a fresh install. A WebView that swallowed the back key
			// would strand the user on the journal screen with no way out.
			await withState(page, "create a journal", async () => {
				await tap(page, '[aria-label="Add journal"]');
				await typeText(page, "#journal-name", "Device test journal");
				await tapText(page, "Create journal");
				await page.waitForFunction(
					() => document.body.innerText.includes("Device test journal"),
					{ timeout: 30_000 },
				);
			});

			await withState(page, "open the journal", async () => {
				await tap(page, '[aria-label="Select journal Device test journal"]');
				await page.waitForFunction(
					() => /^#\/entries\/[^/]+$/.test(location.hash),
					{ timeout: 30_000 },
				);
			});
			const deeper = page.url();

			await adb(["shell", "input", "keyevent", "4"]);
			await page.waitForFunction(
				(expected) => location.hash !== expected,
				{ timeout: 15_000 },
				deeper,
			);
			assert.match(page.url(), /#\/entries$/, "back should return to the list");
		} finally {
			await browser.disconnect();
		}
	});

	it("offers a fully on-device path when offline is chosen", async () => {
		const { browser, page } = await openApp({ selector: "#email" });
		try {
			await withState(page, "choose offline", async () => {
				await tapText(page, "Offline");
				await page.waitForFunction(
					() =>
						document.body.innerText.includes(
							"Start journaling without a server",
						),
					{ timeout: 15_000 },
				);
			});

			// No server account exists yet, so the only way in is a name plus the
			// device's own lock - the path the web build does not have.
			const fields = await page.$$eval("input", (els) =>
				els.map((e) => ({ id: e.id, type: e.type })),
			);
			assert.ok(
				fields.some((f) => f.id === "local-name"),
				`expected a local name field, saw ${JSON.stringify(fields)}`,
			);
			assert.ok(
				!fields.some((f) => f.id === "email"),
				"the offline path should not ask for server credentials",
			);
		} finally {
			await browser.disconnect();
		}
	});

	it("exposes the app to the Android OS as a real activity", async () => {
		const { browser } = await openApp({ selector: "#email" });
		try {
			const tree = await nativeTree();
			assert.match(tree, /WebView/, "the app should present a WebView");
			// The package is visible to the OS, which is what makes this a real
			// installed app rather than a browser tab.
			assert.match(tree, /com\.memonest\.app/);

			const focused = await adb([
				"shell",
				"dumpsys window | grep mCurrentFocus",
			]);
			assert.match(focused, /com\.memonest\.app/);
		} finally {
			await browser.disconnect();
		}
	});
});
