import { spawn } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { setup, teardown } from "./setup.mjs";

/**
 * Brings up the emulator, the Docker stack and the APK, then runs the device
 * specs. Setup lives here rather than in a spec file so a failure to boot the
 * emulator is reported as a harness problem instead of nine failing tests.
 */
const here = dirname(fileURLToPath(import.meta.url));

try {
	await setup();
} catch (error) {
	console.error("[device] setup failed:", error);
	await teardown();
	process.exit(1);
}

const specs = process.argv.slice(2);
const child = spawn(
	process.execPath,
	["--test", ...(specs.length > 0 ? specs : ["android.spec.mjs"])],
	{ cwd: here, stdio: "inherit" },
);

const finish = async (code) => {
	await teardown();
	process.exit(code ?? 1);
};

child.on("close", (code) => finish(code));
child.on("error", (error) => {
	console.error("[device] could not run the specs:", error);
	finish(1);
});
