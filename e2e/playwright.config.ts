import { defineConfig } from "@playwright/test";

export default defineConfig({
	testDir: ".",
	testIgnore: ["device/**"],
	timeout: 60_000,
	expect: { timeout: 10_000 },
	reporter: [["list"]],
	use: {
		baseURL: "http://localhost:5173",
		trace: "retain-on-failure",
	},
	webServer: {
		command: "node e2e/stack-up.mjs",
		cwd: "..",
		url: "http://localhost:5173",
		reuseExistingServer: true,
		timeout: 240_000,
	},
	projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
