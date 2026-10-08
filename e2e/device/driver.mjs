import puppeteer from "puppeteer-core";
import {
	APP_ID,
	adb,
	adbOrNull,
	appPid,
	forwardDevtools,
} from "./emulator.mjs";

const ORIGIN = "https://localhost";

// How long a tap holds. A finger is on the glass for tens of milliseconds, and
// dispatching touchStart/touchEnd in the same tick can be treated as a
// flick rather than a press.
const TAP_HOLD_MS = 60;

/**
 * Puts the device into a known state and returns a handle on the app's WebView.
 *
 * `clear` wipes the app's data, so the next launch looks like a fresh install:
 * no account, no on-device journal store, no stored preferences.
 *
 * The WebView is driven over CDP through Puppeteer rather than Playwright,
 * because Android's WebView does not implement the browser-context management
 * that Playwright's connectOverCDP requires; the connection fails with
 * "Browser context management is not supported". Puppeteer only needs the flat
 * CDP surface a WebView exposes.
 *
 * There is deliberately no long-lived connection across tests. `pm clear` and
 * `am force-stop` both kill the app process, and the devtools socket is named
 * after its pid, so the old forward and the old WebSocket target are gone by
 * the time the app comes back. Reattaching per test is the only reliable shape.
 */
export async function openApp({
	clear = true,
	selector = "body",
	timeoutMs = 60_000,
	attempts = 2,
} = {}) {
	let lastError;
	for (let attempt = 1; attempt <= attempts; attempt++) {
		try {
			return await launchApp({ clear, selector, timeoutMs });
		} catch (error) {
			lastError = error;
			await adb(["shell", "am", "force-stop", APP_ID]).catch(() => {});
			if (attempt < attempts) {
				console.log(`[device] ${APP_ID} did not come up, relaunching`);
			}
		}
	}
	throw lastError;
}

async function launchApp({ clear, selector, timeoutMs }) {
	if (clear) {
		await adb(["shell", "pm", "clear", APP_ID]);
		// pm clear kills the app asynchronously. Launching straight away can race
		// that kill, and the app then comes back with the data it was supposed to
		// have lost, so wait for the process to actually be gone.
		await waitFor(async () => (await appPid()) === null, `${APP_ID} to stop`);
	} else {
		await adb(["shell", "am", "force-stop", APP_ID]);
		await waitFor(async () => (await appPid()) === null, `${APP_ID} to stop`);
	}

	await adb([
		"shell",
		"am",
		"start",
		"-W",
		"-n",
		`${APP_ID}/.MainActivity`,
		"-a",
		"android.intent.action.MAIN",
		"-c",
		"android.intent.category.LAUNCHER",
	]);

	const pid = await waitFor(() => appPid(), `${APP_ID} to start`);
	const endpoint = await forwardDevtools(pid);
	const browser = await puppeteer.connect({ browserURL: endpoint });

	try {
		const page = await waitForRendered(browser, selector, { timeoutMs });
		return { browser, page, pid };
	} catch (error) {
		await browser.disconnect().catch(() => {});
		throw error;
	}
}

/**
 * Aligns the page's layout viewport with the real screen.
 *
 * An Android WebView reached over CDP reports its window correctly
 * (outerWidth/screen) but reports a visual viewport frozen at 800x600, so
 * element boxes are computed against a canvas wider than the display and taps
 * past the right edge land nowhere. Overriding the device metrics through CDP
 * makes innerWidth and devicePixelRatio match the hardware, after which boxes
 * and touch coordinates agree with what is actually on screen. The frozen
 * metrics never correct themselves, so the override cannot be skipped.
 *
 * The size is read from the device rather than hard-coded so the suite follows
 * whichever AVD it is pointed at.
 *
 * The override empties the DOM, and the WebView does not reliably repaint on
 * its own afterwards - it usually comes back within a few seconds, but
 * sometimes never comes back at all, which shows up as a test that hangs on a
 * blank page rather than as an obvious error. The metrics themselves are
 * correct the moment the override lands, so instead of waiting on a repaint the
 * page is reloaded: the app then boots once with the right metrics already in
 * place, and the override survives the reload because it is session-level
 * emulation rather than something baked into the page.
 *
 * Mobile emulation is deliberately not requested. The app is already a mobile
 * web app served with its own viewport meta tag, and asking for it puts the
 * WebView on a heavier emulation path that wedged on roughly a third of
 * launches where the plain override did not.
 */
async function useDeviceViewport(page) {
	const density = Number(
		(await adbOrNull(["shell", "wm", "density"]))?.match(/\d+$/)?.[0] ?? 160,
	);
	const deviceScaleFactor = density / 160;
	const { width, height } = await page.evaluate(() => ({
		// outerWidth is the WebView's own box in CSS px, which the device
		// reports correctly even when innerWidth does not.
		width: Math.round(window.outerWidth),
		height: Math.round(window.outerHeight),
	}));
	await page.setViewport({
		width: width || Math.round((await physicalWidth()) / deviceScaleFactor),
		height,
		deviceScaleFactor,
		isMobile: false,
		hasTouch: true,
	});
	await page.reload({ waitUntil: "domcontentloaded" });
}

async function physicalWidth() {
	const size = await adbOrNull(["shell", "wm", "size"]);
	return Number(size?.match(/(\d+)x(\d+)/)?.[1] ?? 1080);
}

/**
 * Waits for a WebView target that has actually rendered, and gives it the
 * right device geometry.
 *
 * A freshly launched app publishes its target before the bundle has run, and
 * the router's views are lazily imported, so a target can sit at its final URL
 * with an empty body for a moment. Every candidate target is therefore polled
 * until one satisfies the selector, rather than committing to the first one
 * that appears.
 *
 * The viewport override has to be applied in a specific order. Reading the
 * target's real size only makes sense once it has rendered, and overriding a
 * target that is still booting can leave it blank indefinitely, so the sequence
 * is: render, override and reload, render again. The override happens once per
 * target, because re-applying it on every poll would keep knocking the app
 * blank faster than it can recover.
 */
async function waitForRendered(browser, selector, { timeoutMs = 60_000 } = {}) {
	const deadline = Date.now() + timeoutMs;
	const overridden = new WeakSet();
	let lastSeen = "no app target yet";
	let overriddenYet = false;
	for (;;) {
		const pages = await browser.pages();
		const candidates = pages.filter((p) => p.url().startsWith(ORIGIN));
		if (candidates.length === 0) {
			lastSeen = `no ${ORIGIN} target (saw ${pages.map((p) => p.url()).join(", ") || "nothing"})`;
		}
		for (const page of candidates) {
			if (!overridden.has(page)) {
				// Only safe to size a target once it has actually rendered.
				if ((await rendered(page, selector, 1_000)) !== true) continue;
				overridden.add(page);
				overriddenYet = true;
				await useDeviceViewport(page);
			}
			const ready = await rendered(page, selector, 5_000);
			if (ready === true) return page;
			lastSeen = `${page.url()} shows ${ready}`;
		}
		if (Date.now() > deadline) {
			// Naming which stage stalled is what makes a failure diagnosable in a
			// single run: a blank page after the reload is a different problem from
			// an app that never booted.
			const stage = overriddenYet
				? "after the device viewport was applied and the page reloaded"
				: "while the app was still booting";
			throw new Error(
				`the app never showed ${selector} within ${timeoutMs}ms ${stage}. Last seen: ${lastSeen}`,
			);
		}
		await sleep(500);
	}
}

/** True when the selector is present, otherwise a description of what is. */
async function rendered(page, selector, timeout) {
	const found = await page
		.waitForSelector(selector, { timeout })
		.then(() => true)
		.catch(() => false);
	if (found) return true;
	const text = await page
		.evaluate(() => document.body.innerText)
		.catch(() => "<unreadable>");
	return text.trim() ? JSON.stringify(text.slice(0, 200)) : "an empty page";
}

/**
 * Taps through the WebView's real input pipeline rather than dispatching a
 * synthetic DOM click, so touch-only listeners and the platform's own event
 * handling are exercised the way a finger would.
 */
export async function tap(page, selector) {
	const element = await page.waitForSelector(selector, { timeout: 15_000 });
	await element.scrollIntoView();
	await tapElement(page, element, selector);
}

async function tapElement(page, element, label) {
	const box = await element.boundingBox();
	if (!box) throw new Error(`${label} has no layout box to tap`);
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;

	// Guard against the tap landing on whatever happens to be painted there: if
	// the element under the tap point is not the intended one, the coordinates
	// are wrong and the failure would otherwise be a silent mis-click. The
	// target is marked for the duration of the check so this works for elements
	// that have no id.
	await element.evaluate((el) => el.setAttribute("data-tap-target", ""));
	const problem = await page.evaluate(
		(px, py) => {
			const el = document.elementFromPoint(px, py);
			if (!el) return "nothing is painted there";
			if (el.closest("[data-tap-target]")) return null;
			const id = el.id ? `#${el.id}` : "";
			return `${el.tagName.toLowerCase()}${id} is on top of it`;
		},
		x,
		y,
	);
	await element.evaluate((el) => el.removeAttribute("data-tap-target"));
	if (problem) {
		throw new Error(
			`cannot tap ${label}: at (${Math.round(x)}, ${Math.round(y)}) ${problem}`,
		);
	}

	const cdp = await page.createCDPSession();
	await cdp.send("Input.dispatchTouchEvent", {
		type: "touchStart",
		touchPoints: [{ x, y, radiusX: 8, radiusY: 8, force: 1 }],
	});
	await sleep(TAP_HOLD_MS);
	await cdp.send("Input.dispatchTouchEvent", {
		type: "touchEnd",
		touchPoints: [],
	});
	await cdp.detach();
}

/** Taps a button or link by its exact visible label. */
export async function tapText(page, text) {
	const handle = await page.evaluateHandle((label) => {
		const nodes = [...document.querySelectorAll("button, a, [role=button]")];
		return nodes.find((n) => n.textContent.trim() === label) ?? null;
	}, text);
	const element = handle.asElement();
	if (!element) {
		const seen = await page.$$eval("button, a, [role=button]", (els) =>
			els.map((e) => e.textContent.trim()).filter(Boolean),
		);
		throw new Error(
			`no tappable element labelled "${text}" (saw: ${seen.join(", ")})`,
		);
	}
	await element.scrollIntoView();
	await tapElement(page, element, `"${text}"`);
}

/**
 * Types into a field through the keyboard, the way a user would.
 *
 * The value is verified afterwards and retried once. Focus does not always
 * land on the first tap - a re-render between the tap and the first keystroke
 * drops it - and a half-typed username produces a confusing "wrong
 * credentials" failure rather than an obvious "the field lost focus".
 */
export async function typeText(page, selector, value) {
	const element = await page.waitForSelector(selector, { timeout: 15_000 });

	for (let attempt = 1; attempt <= 2; attempt++) {
		await element.scrollIntoView();
		await tapElement(page, element, selector);
		await page.waitForFunction(
			(sel) => document.activeElement?.id === sel.slice(1),
			{ timeout: 5_000 },
			selector,
		);
		await page.keyboard.type(value, { delay: 30 });
		const typed = await element.evaluate((el) => el.value);
		if (typed === value) return;
		if (attempt === 2) {
			throw new Error(
				`typed "${typed}" into ${selector} but expected "${value}"`,
			);
		}
		await element.evaluate((el) => {
			el.value = "";
			el.dispatchEvent(new Event("input", { bubbles: true }));
		});
	}
}

export async function hasText(page, text) {
	return page.evaluate((t) => document.body.innerText.includes(t), text);
}

export async function buttonLabels(page) {
	return page.$$eval("button", (els) =>
		els.map((e) => e.textContent.trim()).filter(Boolean),
	);
}

/** The Android OS's own view tree, for asserting on native chrome. */
export async function nativeTree() {
	await adb(["shell", "uiautomator", "dump", "/sdcard/memonest-ui.xml"]);
	return adb(["shell", "cat", "/sdcard/memonest-ui.xml"]);
}

/**
 * Waits for an Android system dialog to appear, matched against the OS view
 * tree. Anything raised by the platform - the credential prompt, a permission
 * dialog - lives outside the WebView, so it is invisible to the DOM and can
 * only be observed this way.
 */
export async function waitForNativeDialog(
	pattern,
	{ timeoutMs = 20_000 } = {},
) {
	const deadline = Date.now() + timeoutMs;
	let tree = "";
	for (;;) {
		tree = await nativeTree();
		if (pattern.test(tree)) return tree;
		if (Date.now() > deadline) {
			throw new Error(
				`no native dialog matching ${pattern} appeared. Tree text: ${textsOf(tree).join(", ")}`,
			);
		}
		await sleep(500);
	}
}

function textsOf(xml) {
	return [...xml.matchAll(/text="([^"]+)"/g)].map((m) => m[1]).filter(Boolean);
}

async function waitFor(fn, what, { timeoutMs = 60_000 } = {}) {
	const deadline = Date.now() + timeoutMs;
	for (;;) {
		const value = await fn();
		if (value) return value;
		if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
		await sleep(500);
	}
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
