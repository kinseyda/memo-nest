/**
 * Throwaway: records the distinct frames the WebView paints during a launch,
 * to confirm no app-layout frame is painted before the route is ruled on.
 */
import puppeteer from "puppeteer-core";
import {
	adb,
	adbOrNull,
	appPid,
	bootEmulator,
	clearAppData,
	forceStopApp,
	forwardDevtools,
	launchApp,
	waitFor,
} from "./emulator.mjs";

const ORIGIN = "https://localhost";

await bootEmulator("memonest-test");

const RECORDER = () => {
	const frames = [];
	let last = null;
	const record = () => {
		let sig;
		try {
			const navs = document.querySelectorAll(
				"nav, [data-sidebar], .nav-bar",
			).length;
			const text = (document.body?.innerText ?? "")
				.replace(/\s+/g, " ")
				.trim()
				.slice(0, 70);
			sig = `${navs} | ${text}`;
		} catch {
			sig = "unreadable";
		}
		if (sig !== last) {
			frames.push({ t: Math.round(performance.now()), sig });
			last = sig;
		}
	};
	record();
	setInterval(record, 10);
	try {
		(function loop() {
			record();
			requestAnimationFrame(loop);
		})();
	} catch {}
	window.__frames = frames;
};

await clearAppData();
await forceStopApp();
await waitFor(`${"com.memonest.app"} to stop`, async () => (await appPid()) === null);
await launchApp();
const pid = await waitFor("the app to start", () => appPid());
const endpoint = await forwardDevtools(pid);
const browser = await puppeteer.connect({ browserURL: endpoint });

try {
	const page = await waitFor(
		"a WebView target",
		async () => (await browser.pages()).find((p) => p.url().startsWith(ORIGIN)),
		{ timeoutMs: 60_000, intervalMs: 200 },
	);

	const density = Number(
		(await adbOrNull(["shell", "wm", "density"]))?.match(/\d+$/)?.[0] ?? 160,
	);
	const { width, height } = await page.evaluate(() => ({
		width: Math.round(window.outerWidth),
		height: Math.round(window.outerHeight),
	}));
	await page.setViewport({
		width: width || 411,
		height,
		deviceScaleFactor: density / 160,
		isMobile: false,
		hasTouch: true,
	});

	await page.evaluateOnNewDocument(RECORDER);
	await page.reload({ waitUntil: "domcontentloaded" });
	await page.waitForSelector("#email", { timeout: 60_000 });
	await new Promise((r) => setTimeout(r, 1500));

	const frames = await page.evaluate(() => window.__frames ?? []);
	console.log(`\nviewport ${width}x${height} @${density}dpi\n`);
	for (const f of frames) {
		const [navs, ...rest] = f.sig.split(" | ");
		console.log(
			`${String(f.t).padStart(6)}ms  nav=${navs}  ${rest.join(" | ")}`,
		);
	}
	const navFrames = frames.filter((f) => !f.sig.startsWith("0 |"));
	console.log(
		navFrames.length === 0
			? "\nOK: no nav surface painted during the launch"
			: `\nFAIL: ${navFrames.length} frame(s) painted a nav surface`,
	);
} finally {
	await browser.disconnect().catch(() => {});
}
