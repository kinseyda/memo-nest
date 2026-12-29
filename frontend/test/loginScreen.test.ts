import { describe, expect, it } from "vitest";
import {
	initialAuthMode,
	loginScreenForNative,
	loginScreenForWeb,
} from "../src/lib/loginScreen";

describe("initialAuthMode", () => {
	it("opens on offline for a native device with a saved account", () => {
		expect(
			initialAuthMode({ native: true, hasOfflineAccount: true }),
		).toBe("offline");
	});

	it("opens on online for a native device with no saved account", () => {
		expect(
			initialAuthMode({ native: true, hasOfflineAccount: false }),
		).toBe("online");
	});

	it("opens on online when a server sign-in was requested", () => {
		expect(
			initialAuthMode({
				native: true,
				hasOfflineAccount: true,
				preferServerSignIn: true,
			}),
		).toBe("online");
	});

	it("always opens on online on web", () => {
		expect(
			initialAuthMode({ native: false, hasOfflineAccount: true }),
		).toBe("online");
	});
});

describe("loginScreenForNative", () => {
	it("shows the server form in online mode", () => {
		expect(loginScreenForNative("online", true)).toBe("onlineForm");
		expect(loginScreenForNative("online", false)).toBe("onlineForm");
	});

	it("shows unlock in offline mode with an account", () => {
		expect(loginScreenForNative("offline", true)).toBe("offlineUnlock");
	});

	it("shows local start in offline mode without an account", () => {
		expect(loginScreenForNative("offline", false)).toBe("offlineStart");
	});
});

describe("loginScreenForWeb", () => {
	it("keeps the server form when a server is unreachable", () => {
		expect(
			loginScreenForWeb({
				noNetwork: false,
				hasOfflineAccount: true,
				isLocalAccount: false,
			}),
		).toBe("onlineForm");
	});

	it("offers unlock when there is no network and an account", () => {
		expect(
			loginScreenForWeb({
				noNetwork: true,
				hasOfflineAccount: true,
				isLocalAccount: false,
			}),
		).toBe("offlineUnlock");
	});

	it("needs a network for first use on web", () => {
		expect(
			loginScreenForWeb({
				noNetwork: true,
				hasOfflineAccount: false,
				isLocalAccount: false,
			}),
		).toBe("webNeedsNetwork");
	});
});
