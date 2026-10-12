import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { EOL } from "node:os";

const SDK = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? "";
const EMULATOR = SDK ? `${SDK}\\emulator\\emulator.exe` : "emulator";
const ADB = SDK ? `${SDK}\\platform-tools\\adb.exe` : "adb";

export const APP_ID = "com.memonest.app";
export const ACTIVITY = `${APP_ID}/.MainActivity`;

// The device credential the offline-unlock test satisfies. The app allows a
// device PIN as well as biometrics, which is the part an emulator can actually
// drive: enrolling a fingerprint also needs a PIN to protect.
export const DEVICE_PIN = "1234";

// The emulator reaches the host's loopback through 10.0.2.2, so the bundle is
// built against that instead of whatever LAN IP .env.android carries.
export const EMULATOR_BACKEND_URL =
	process.env.DEVICE_BACKEND_URL ?? "http://10.0.2.2:3000";

function run(cmd, args, opts = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(cmd, args, { ...opts, shell: false });
		let out = "";
		let err = "";
		child.stdout.on("data", (d) => (out += d));
		child.stderr.on("data", (d) => (err += d));
		child.on("error", reject);
		child.on("close", (code) => {
			if (code === 0) resolve({ out, err });
			else reject(new Error(`${cmd} exited ${code}\n${out}\n${err}`));
		});
	});
}

// The serial of the emulator the suite drives. Every device command is pinned
// to it, so a physical device plugged into the host is never a target: the
// suite only ever runs against the headless emulator.
let serial = null;

// Host-level adb commands do not take a device selector.
const HOST_COMMANDS = new Set([
	"devices",
	"version",
	"start-server",
	"kill-server",
]);

export async function adb(args, opts = {}) {
	const selector = serial && !HOST_COMMANDS.has(args[0]) ? ["-s", serial] : [];
	const { out } = await run(ADB, [...selector, ...args], opts);
	return out.trim();
}

export async function adbOrNull(args) {
	try {
		return await adb(args);
	} catch {
		return null;
	}
}

async function attachedSerials() {
	const { out } = await run(ADB, ["devices"]);
	return out
		.split(/\r?\n/)
		.slice(1)
		.map((l) => l.trim().split(/\s+/))
		.filter((p) => p[1] === "device")
		.map((p) => p[0]);
}

/** Emulator serials only; a physical device is never a candidate. */
async function emulatorSerials() {
	return (await attachedSerials()).filter((s) => s.startsWith("emulator-"));
}

/** The AVD name a running emulator reports, used to disambiguate serials. */
async function runningAvdName(s) {
	const { out } = await run(ADB, ["-s", s, "emu", "avd", "name"]);
	return out.split(/\r?\n/)[0].trim();
}

export async function waitFor(
	what,
	fn,
	{ timeoutMs = 120_000, intervalMs = 1000 } = {},
) {
	const deadline = Date.now() + timeoutMs;
	let lastError;
	for (;;) {
		try {
			const value = await fn();
			if (value) return value;
		} catch (error) {
			lastError = error;
		}
		if (Date.now() > deadline) {
			throw new Error(
				`timed out after ${timeoutMs}ms waiting for ${what}` +
					(lastError ? `: ${lastError.message}` : ""),
			);
		}
		await sleep(intervalMs);
	}
}

async function hasBooted() {
	const done = await adbOrNull(["shell", "getprop", "sys.boot_completed"]);
	return done === "1";
}

/**
 * Chooses which running emulator to drive, preferring the one for `avd`.
 *
 * Only emulator serials are candidates, so a connected phone is never picked.
 * When several emulators run and none matches `avd` the choice would be
 * ambiguous, so it fails loudly rather than guessing.
 */
async function pickEmulator(candidates, avd) {
	for (const s of candidates) {
		if ((await runningAvdName(s)) === avd) return s;
	}
	if (candidates.length === 1) return candidates[0];
	throw new Error(
		`cannot tell which emulator to use: running ${candidates.join(", ")}, ` +
			`none named ${avd}. Stop the others or set DEVICE_AVD.`,
	);
}

export async function bootEmulator(avd) {
	if (!existsSync(EMULATOR)) {
		throw new Error(
			`Android emulator not found at ${EMULATOR}. Set ANDROID_HOME to your SDK.`,
		);
	}
	const running = await emulatorSerials();
	if (running.length > 0) {
		serial = await pickEmulator(running, avd);
		console.log(`[device] reusing running emulator ${serial} for ${avd}`);
	} else {
		console.log(`[device] booting ${avd}`);
		// Detached so the emulator outlives this process; the suite stops it itself.
		const child = spawn(
			EMULATOR,
			["-avd", avd, "-no-window", "-no-audio", "-no-boot-anim"],
			{ detached: true, stdio: "ignore" },
		);
		child.unref();
		// The serial only appears once the emulator registers with adb, so wait
		// for the emulator itself before pinning it.
		serial = await waitFor(
			`${avd} to appear as an emulator`,
			async () => (await emulatorSerials())[0] ?? false,
			{ timeoutMs: 300_000 },
		);
	}
	await waitFor(`${serial} to finish booting`, hasBooted, {
		timeoutMs: 300_000,
	});
	// Package manager is still settling right after boot; unlock the user so
	// installs and activity launches are not silently dropped.
	await waitFor(
		"boot to settle",
		async () => {
			const v = await adbOrNull(["shell", "getprop", "dev.bootcomplete"]);
			return v === "1";
		},
		{ timeoutMs: 180_000 },
	);
	await adb(["shell", "input", "keyevent", "82"]).catch(() => {});
	console.log("[device] emulator ready");
}

export async function stopEmulator() {
	for (const s of await emulatorSerials()) {
		await run(ADB, ["-s", s, "emu", "kill"]).catch(() => {});
	}
}

export async function installApk(apkPath) {
	console.log(`[device] installing ${apkPath}`);
	await adb(["install", "-r", "-g", apkPath], { timeout: 300_000 });
}

export async function clearAppData() {
	await adb(["shell", "pm", "clear", APP_ID]);
}

/**
 * Puts a known device credential in place. The app gates offline access behind
 * the device's own lock, and without one enrolled the credential dialog has
 * nothing to accept and every unlock test would fail for the wrong reason.
 *
 * Enrolling a PIN raises the keyguard, and a locked device leaves packages
 * disabled, so the app cannot be launched afterwards. The credential is
 * therefore entered once to get the keyguard back down.
 */
export async function setDevicePin() {
	await adbOrNull(["shell", "locksettings", "set-pin", DEVICE_PIN]);
	await unlockDevice();
}

/** Swipes the keyguard away and enters the PIN, leaving the device unlocked. */
export async function unlockDevice() {
	const { width, height } = await physicalSize();
	await adbOrNull(["shell", "input", "keyevent", "224"]); // WAKEUP
	await sleep(500);
	await adbOrNull([
		"shell",
		"input",
		"swipe",
		String(Math.round(width / 2)),
		String(Math.round(height * 0.8)),
		String(Math.round(width / 2)),
		String(Math.round(height * 0.25)),
	]);
	await sleep(500);
	await adbOrNull(["shell", "input", "text", DEVICE_PIN]);
	await adbOrNull(["shell", "input", "keyevent", "66"]); // ENTER
	await waitFor(
		"the keyguard to be dismissed",
		async () => !(await keyguardShowing()),
	);
}

async function keyguardShowing() {
	const windows = await adbOrNull(["shell", "dumpsys", "window"]);
	return /isKeyguardShowing=true/.test(windows ?? "");
}

async function physicalSize() {
	const size = await adbOrNull(["shell", "wm", "size"]);
	const [, width, height] = size?.match(/(\d+)x(\d+)/) ?? [];
	return { width: Number(width ?? 1080), height: Number(height ?? 2400) };
}

/**
 * Re-enables the app, in case a package manager left it disabled. Installing
 * while the keyguard was up is enough to produce that state, and a disabled
 * package reports its activity as missing rather than as unavailable.
 */
export async function enableApp() {
	await adbOrNull(["shell", "pm", "enable", APP_ID]);
}

export async function launchApp() {
	await adb([
		"shell",
		"am",
		"start",
		"-W",
		"-n",
		ACTIVITY,
		"-a",
		"android.intent.action.MAIN",
		"-c",
		"android.intent.category.LAUNCHER",
	]);
}

export async function forceStopApp() {
	await adbOrNull(["shell", "am", "force-stop", APP_ID]);
}

export async function appPid() {
	const pid = await adbOrNull(["shell", "pidof", APP_ID]);
	return pid ? Number(pid) : null;
}

export const DEVTOOLS_PORT = 9222;

/**
 * Forwards the app's WebView devtools socket to a local port. A debug build
 * enables WebView debugging, which is what makes the hybrid suite possible.
 */
export async function forwardDevtools(pid) {
	await adb([
		"forward",
		`tcp:${DEVTOOLS_PORT}`,
		`localabstract:webview_devtools_remote_${pid}`,
	]);
	return `http://localhost:${DEVTOOLS_PORT}`;
}

export async function screenshot(name) {
	const out = `e2e/test-results/device/${name}.png`;
	await adb(["shell", "mkdir", "-p", "/sdcard/memonest-shots"]);
	await adb(["shell", "screencap", "-p", `/sdcard/memonest-shots/${name}.png`]);
	await adb(["pull", `/sdcard/memonest-shots/${name}.png`, out]);
	return out;
}

export { run, sleep, EOL };
