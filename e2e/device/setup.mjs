import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import {
	APP_ID,
	EMULATOR_BACKEND_URL,
	adb,
	adbOrNull,
	appPid,
	bootEmulator,
	clearAppData,
	enableApp,
	forwardDevtools,
	launchApp,
	run,
	setDevicePin,
	stopEmulator,
	waitFor,
} from "./emulator.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..", "..");
const frontendDir = resolve(repoRoot, "frontend");
const apkPath = resolve(
	frontendDir,
	"android/app/build/outputs/apk/debug/app-debug.apk",
);

export const AVD = process.env.DEVICE_AVD ?? "memonest-test";

/** True when an emulator was already running, so teardown leaves it alone. */
let adoptedExisting = false;

export async function setup() {
	adoptedExisting = Boolean(
		await adbOrNull(["devices"]).then((o) => o.includes("emulator-")),
	);
	await bootEmulator(AVD);

	await run("docker", ["compose", "up", "-d"], { cwd: repoRoot });
	await waitForStack();

	// The backend URL is baked into the bundle at build time, so the APK is
	// rebuilt whenever the app source is newer than the last build.
	await ensureApk();
	await run(adbPath(), ["install", "-r", "-g", apkPath], { timeout: 300_000 });

	// Every run starts from a device with no account, no on-device store and no
	// stored preferences: the state a freshly installed app would have.
	await clearAppData();
	// Enrolling the device credential locks the keyguard, which in turn can
	// leave the app disabled, so the device is unlocked and the app re-enabled
	// before anything tries to launch it.
	await setDevicePin();
	await enableApp();
	await launchApp();

	await waitFor(`${APP_ID} to be running`, () => appPid(), {
		timeoutMs: 120_000,
	});
	await forwardDevtools(await appPid());

	// The first WebView launch on a cold image pays for dex optimisation and
	// can take far longer than any later one. Warm it here so the first spec
	// is not the one that pays, and measures the app rather than the emulator.
	await warmUp();
}

/** Launches the app once and waits for its shell to render. */
async function warmUp() {
	const pid = await appPid();
	if (!pid) return;
	await forwardDevtools(pid);
	const endpoint = await forwardDevtools(pid);
	const browser = await puppeteer.connect({ browserURL: endpoint });
	try {
		const deadline = Date.now() + 120_000;
		for (;;) {
			const pages = await browser.pages();
			const page = pages.find((p) => p.url().startsWith("https://localhost"));
			if (page) {
				await page.waitForSelector("body", { timeout: 5_000 }).catch(() => {});
				console.log("[device] warm-up complete");
				return;
			}
			if (Date.now() > deadline) {
				console.log("[device] warm-up: app never rendered, continuing");
				return;
			}
			await new Promise((r) => setTimeout(r, 500));
		}
	} finally {
		await browser.disconnect().catch(() => {});
	}
}

export async function teardown() {
	if (!adoptedExisting) await stopEmulator();
}

function adbPath() {
	const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
	return sdk ? join(sdk, "platform-tools", "adb.exe") : "adb";
}

async function ensureApk() {
	if (existsSync(apkPath) && !isStale(apkPath, frontendDir)) {
		console.log("[device] APK is up to date");
		return;
	}
	console.log("[device] building the Android bundle and APK");
	const env = { ...process.env, VITE_BACKEND_URL: EMULATOR_BACKEND_URL };
	await run("npm", ["run", "build:android"], { cwd: frontendDir, env });
	await run("npx", ["cap", "sync", "android"], { cwd: frontendDir, env });
	await run("./gradlew.bat", ["assembleDebug", "--console=plain"], {
		cwd: resolve(frontendDir, "android"),
		env: { ...env, ANDROID_HOME: process.env.ANDROID_HOME },
	});
}

/**
 * True when anything under `dir` was modified after the APK was built. A full
 * recursive sweep is enough here: it is a few thousand files and runs once.
 */
function isStale(apk, dir) {
	const built = statSync(apk).mtimeMs;
	const stack = [dir];
	while (stack.length > 0) {
		const current = stack.pop();
		for (const entry of readdirSync(current, { withFileTypes: true })) {
			if (entry.name === "node_modules" || entry.name === "android") continue;
			const full = join(current, entry.name);
			if (entry.isDirectory()) {
				stack.push(full);
			} else if (statSync(full).mtimeMs > built) {
				return true;
			}
		}
	}
	return false;
}

async function waitForStack() {
	const endpoints = [
		"http://localhost:3567/hello",
		"http://localhost:3000/health",
	];
	await waitFor(
		"the Docker stack",
		async () => {
			const results = await Promise.all(
				endpoints.map((url) =>
					fetch(url, { signal: AbortSignal.timeout(3000) }).then(
						(response) => response.ok,
						() => false,
					),
				),
			);
			return results.every(Boolean);
		},
		{ timeoutMs: 240_000, intervalMs: 3000 },
	);
}
